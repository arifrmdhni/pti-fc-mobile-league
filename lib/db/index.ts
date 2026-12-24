import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema'

// The Neon integration sets NEON_DATABASE_URL in every environment. DATABASE_URL is
// a legacy production-only variable that points at the previous Neon project, so
// prefer the integration URL to keep preview and production on one database.
const connectionString =
  process.env.NEON_DATABASE_URL ?? process.env.DATABASE_URL ?? process.env.NEON_POSTGRES_URL

// Keep one pool per process. Next dev re-evaluates route modules on edit/reload, and
// without this every reload leaks a pool and pays the ~2s Neon handshake again.
const globalForDb = globalThis as unknown as { leaguePool?: Pool; leaguePoolUrl?: string }

if (!globalForDb.leaguePool || globalForDb.leaguePoolUrl !== connectionString) {
  globalForDb.leaguePool = new Pool({
    connectionString,
    max: 5,
    // Neon is ~260ms away from here, so a reconnect costs ~2s. Keep idle
    // connections around far longer than the 10s pg default.
    idleTimeoutMillis: 5 * 60 * 1000,
    connectionTimeoutMillis: 15 * 1000,
    keepAlive: true,
  })
  globalForDb.leaguePoolUrl = connectionString
}

export const pool = globalForDb.leaguePool

export const db = drizzle(pool, { schema })
