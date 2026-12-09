import "server-only"

import { Pool } from "@neondatabase/serverless"
import { drizzle } from "drizzle-orm/neon-http"
import { drizzle as drizzleTransaction } from "drizzle-orm/neon-serverless"

import * as schema from "./schema"

const databaseUrl = process.env.DATABASE_URL

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to connect to Neon.")
}

export const db = drizzle(databaseUrl, { schema })
export const transactionDb = drizzleTransaction(
  new Pool({ connectionString: databaseUrl })
)
