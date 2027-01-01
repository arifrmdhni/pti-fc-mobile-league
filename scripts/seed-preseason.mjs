import { Client } from 'pg'

// Seeds the single-elimination pre-season bracket: 18 players -> two play-off
// matches feeding a 16-player knockout bracket, seeded by OVR (highest = seed 1).
//
//   node --env-file=.env.development.local scripts/seed-preseason.mjs           # create + seed if empty
//   node --env-file=.env.development.local scripts/seed-preseason.mjs --reset   # wipe scores & re-seed

const reset = process.argv.includes('--reset')
const url = process.env.NEON_DATABASE_URL || process.env.DATABASE_URL
if (!url) throw new Error('NEON_DATABASE_URL / DATABASE_URL belum diset')

const client = new Client({ connectionString: url })
await client.connect()

await client.query(`
  create table if not exists preseason_matches (
    id serial primary key,
    round integer not null,
    match_no integer not null,
    home_player_id integer,
    away_player_id integer,
    home_source_id integer,
    away_source_id integer,
    home_score integer,
    away_score integer,
    wo text,
    created_at timestamptz not null default now(),
    unique (round, match_no)
  )
`)
await client.query('alter table preseason_matches add column if not exists wo text')

const { rows: existing } = await client.query('select count(*)::int as count from preseason_matches')
if (existing[0].count > 0 && !reset) {
  console.log(`preseason_matches sudah berisi ${existing[0].count} baris — pakai --reset untuk menyusun ulang`)
  await client.end()
  process.exit(0)
}
if (reset) await client.query('truncate preseason_matches restart identity')

const { rows: players } = await client.query('select id, name, ovr from league_players order by ovr desc, id asc')
if (players.length !== 18) throw new Error(`butuh tepat 18 pemain untuk bracket ini, dapat ${players.length}`)

const seed = (n) => players[n - 1].id
console.log('Seeding (OVR):', players.map((p, i) => `${i + 1}. ${p.name} (${p.ovr})`).join(', '))

const insertMatch = async (round, matchNo, homePlayerId, awayPlayerId, homeSourceId, awaySourceId) => {
  const { rows } = await client.query(
    `insert into preseason_matches (round, match_no, home_player_id, away_player_id, home_source_id, away_source_id)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [round, matchNo, homePlayerId, awayPlayerId, homeSourceId, awaySourceId],
  )
  return rows[0].id
}

const seedNextRound = async (round, sourceIds) => {
  const ids = []
  for (let i = 0; i < sourceIds.length; i += 2) {
    ids.push(await insertMatch(round, i / 2 + 1, null, null, sourceIds[i], sourceIds[i + 1]))
  }
  return ids
}

await client.query('begin')
try {
  // Play-off: the four lowest seeds fight for two seats in the 16-player bracket.
  // P1 (seed 16 v 17) lands in the seed-1 slot, P2 (seed 15 v 18) in the seed-2 slot.
  const p1 = await insertMatch(1, 1, seed(16), seed(17), null, null)
  const p2 = await insertMatch(1, 2, seed(15), seed(18), null, null)

  const r16Pairs = [
    [seed(1), null, null, p1],
    [seed(8), seed(9), null, null],
    [seed(5), seed(12), null, null],
    [seed(4), seed(13), null, null],
    [seed(3), seed(14), null, null],
    [seed(6), seed(11), null, null],
    [seed(7), seed(10), null, null],
    [seed(2), null, null, p2],
  ]
  const r16 = []
  for (let i = 0; i < r16Pairs.length; i++) {
    const [home, away, homeSource, awaySource] = r16Pairs[i]
    r16.push(await insertMatch(2, i + 1, home, away, homeSource, awaySource))
  }

  const qf = await seedNextRound(3, r16)
  const sf = await seedNextRound(4, qf)
  await seedNextRound(5, sf)

  await client.query('commit')
  console.log('Bracket pra-musim dibuat: 2 play-off, 8 babak 16 besar, 4 perempat final, 2 semifinal, 1 final.')
} catch (error) {
  await client.query('rollback')
  throw error
} finally {
  await client.end()
}
