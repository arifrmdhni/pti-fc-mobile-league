import { readFileSync } from 'node:fs'
import { Pool } from 'pg'

function loadEnv(path) {
  try {
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '')
    }
  } catch {}
}

loadEnv('.env.development.local')
loadEnv('/vercel/share/.env.project')

const connectionString = process.env.NEON_DATABASE_URL ?? process.env.DATABASE_URL ?? process.env.NEON_POSTGRES_URL
if (!connectionString) {
  console.error('Missing database connection string')
  process.exit(1)
}

const pool = new Pool({ connectionString })
try {
  await pool.query(`
    create table if not exists analytics_events (
      id serial primary key,
      type text not null,
      path text not null,
      referrer text,
      device text not null,
      browser text not null,
      country text,
      visitor_hash text not null,
      session_id text not null,
      created_at timestamptz not null default now()
    )
  `)
  await pool.query('create index if not exists analytics_events_created_at_idx on analytics_events (created_at)')
  await pool.query(
    'create index if not exists analytics_events_type_created_at_idx on analytics_events (type, created_at)',
  )
  console.log('analytics_events table is ready')
} finally {
  await pool.end()
}
