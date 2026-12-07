import { spawn } from "node:child_process"
import { createServer, request } from "node:http"
import { createRequire } from "node:module"
import { posix } from "node:path"
import { pipeline } from "node:stream"

const require = createRequire(import.meta.url)
const publicPort = Number(process.env.PORT ?? 3000)
const internalPort = 3001
const loopback = "localhost"

if (
  !Number.isInteger(publicPort) ||
  publicPort < 1 ||
  publicPort > 65535 ||
  publicPort === internalPort
) {
  throw new Error("PORT must be a valid public port other than 3001.")
}

const next = spawn(
  process.execPath,
  [
    require.resolve("next/dist/bin/next"),
    "start",
    "--hostname",
    loopback,
    "--port",
    String(internalPort),
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(internalPort),
      WORKFLOW_LOCAL_BASE_URL: `http://${loopback}:${internalPort}`,
    },
  }
)

function isPublicPath(url) {
  if (!url?.startsWith("/") || url.startsWith("//")) return false

  // Check the normalized path before forwarding the original request target.
  let path = url.split("?", 1)[0]
  for (let depth = 0; depth < 4; depth++) {
    const normalized = posix.normalize(path.replaceAll("\\", "/")).toLowerCase()
    if (/(?:^|\/)\.well-known\/workflow(?:\/|$)/.test(normalized)) return false

    const decoded = decodeURIComponent(path)
    if (decoded === path) return true
    path = decoded
  }
  return false
}

function forwardedHeaders(headers) {
  const result = { ...headers }
  const connectionHeaders = (headers.connection ?? "").split(",")
  for (const name of [
    ...connectionHeaders,
    "connection",
    "keep-alive",
    "transfer-encoding",
    "trailer",
    "upgrade",
    "proxy-authenticate",
    "proxy-authorization",
    "proxy-connection",
    "te",
  ]) {
    delete result[name.trim().toLowerCase()]
  }
  return result
}

const proxy = createServer((incoming, outgoing) => {
  try {
    if (!isPublicPath(incoming.url)) {
      outgoing.writeHead(404).end()
      return
    }
  } catch {
    outgoing.writeHead(400).end()
    return
  }

  const upstream = request(
    {
      hostname: loopback,
      port: internalPort,
      method: incoming.method,
      path: incoming.url,
      headers: forwardedHeaders(incoming.headers),
    },
    (response) => {
      outgoing.writeHead(
        response.statusCode ?? 502,
        forwardedHeaders(response.headers)
      )
      pipeline(response, outgoing, () => {})
    }
  )

  upstream.on("error", () => {
    if (!outgoing.headersSent) outgoing.writeHead(502).end()
    else outgoing.destroy()
  })
  outgoing.on("close", () => upstream.destroy())
  incoming.on("error", () => upstream.destroy())
  incoming.pipe(upstream)
})

proxy.on("error", (error) => {
  console.error(error)
  process.exitCode = 1
  next.kill()
})
next.on("error", (error) => {
  console.error(error)
  process.exitCode = 1
  proxy.close()
})
next.on("exit", (code) => {
  process.exitCode ??= code ?? 1
  proxy.close()
  proxy.closeAllConnections()
})
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    process.exitCode = 0
    proxy.close()
    next.kill(signal)
  })
}

proxy.listen(publicPort, "0.0.0.0")
