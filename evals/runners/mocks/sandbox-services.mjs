export const botMemoryFile = "/synthetic/MEMORY.md"
export const botDesktopStartupSeconds = 45

export const sandboxServices = {
  connect: unexpected,
  lease: unexpected,
  activeLease: unexpected,
  closeLease: unexpected,
  desktop: unexpected,
}

function unexpected() {
  throw new Error("Configure this sandbox boundary for the current case.")
}

export const connectMeteredSandbox = (...args) =>
  sandboxServices.connect(...args)
export const authorizeSandboxTime = (...args) => sandboxServices.lease(...args)
export const getActiveSandboxLease = (...args) =>
  sandboxServices.activeLease(...args)
export const closeExpiredSandboxLease = (...args) =>
  sandboxServices.closeLease(...args)
export const botSandboxName = (botId) => "bot-" + botId
export const getBotDesktop = (...args) => sandboxServices.desktop(...args)
export const stopBotSandbox = unexpected
export const ensureBotDesktop = async (sandbox) => sandbox
export const ensureComputerUse = async (sandbox) => sandbox
export const retrySandboxRead = async (operation) => operation()
export const sandboxToolFailure = (_error, message) => ({ error: message })

export class UsageLimitError extends Error {}
