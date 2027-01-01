import { randomInt } from 'node:crypto'
import { Client } from 'pg'

// Randomises the pre-season bracket: draws random matchups for the play-off and
// round of 16, then simulates random results for every match. The quarter-final,
// semi-final and final slots keep pointing at their feeder matches.
//
//   node --env-file=.env.development.local scripts/randomize-preseason.mjs                # random draw + random scores
//   node --env-file=.env.development.local scripts/randomize-preseason.mjs --scores-only  # keep OVR seeding, random scores
//   node --env-file=.env.development.local scripts/randomize-preseason.mjs --draw-only    # random draw, scores cleared
//
// Run scripts/seed-preseason.mjs --reset to go back to the OVR-seeded, empty bracket.

const scoresOnly = process.argv.includes('--scores-only')
const drawOnly = process.argv.includes('--draw-only')
const url = process.env.NEON_DATABASE_URL || process.env.DATABASE_URL
if (!url) throw new Error('NEON_DATABASE_URL / DATABASE_URL belum diset')

const ROUND_NAMES = { 1: 'Play-off', 2: '16 Besar', 3: '8 Besar', 4: 'Semifinal', 5: 'Final' }

function shuffle(items) {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function randomScore() {
  const winnerGoals = randomInt(1, 6)
  const loserGoals = randomInt(0, winnerGoals)
  return randomInt(0, 2) === 0 ? [winnerGoals, loserGoals] : [loserGoals, winnerGoals]
}

const client = new Client({ connectionString: url })
await client.connect()

const { rows: players } = await client.query('select id, name, ovr from league_players order by ovr desc, id asc')
const { rows: existing } = await client.query('select id, round, match_no from preseason_matches')
if (players.length !== 18 || existing.length === 0) {
  throw new Error('Jalankan scripts/seed-preseason.mjs dulu sebelum mengacak bracket')
}

const matchId = (round, matchNo) => existing.find((row) => row.round === round && row.match_no === matchNo).id
const name = (id) => players.find((player) => player.id === id).name

await client.query('begin')
try {
  // Reset every score first; results are simulated below from round 1 onwards.
  await client.query('update preseason_matches set home_score = null, away_score = null, wo = null')

  if (!scoresOnly) {
    // Fresh random draw: shuffle all 18 players, the first four enter the
    // play-off, the rest fill the round of 16 around the two play-off winners.
    const draw = shuffle(players).map((player) => player.id)
    const playIn = [
      [draw[0], draw[1]],
      [draw[2], draw[3]],
    ]
    for (let i = 0; i < playIn.length; i++) {
      await client.query('update preseason_matches set home_player_id = $1, away_player_id = $2 where id = $3', [
        playIn[i][0],
        playIn[i][1],
        matchId(1, i + 1),
      ])
    }

    // [homeSeed, awaySeed, homeSource (play-off matchNo), awaySource (play-off matchNo)]
    const r16Pairs = [
      [draw[4], null, null, 1],
      [draw[5], draw[6], null, null],
      [draw[7], draw[8], null, null],
      [draw[9], draw[10], null, null],
      [draw[11], draw[12], null, null],
      [draw[13], draw[14], null, null],
      [draw[15], draw[16], null, null],
      [draw[17], null, null, 2],
    ]
    for (let i = 0; i < r16Pairs.length; i++) {
      const [home, away, homeSource, awaySource] = r16Pairs[i]
      await client.query(
        'update preseason_matches set home_player_id = $1, away_player_id = $2, home_source_id = $3, away_source_id = $4 where id = $5',
        [home, away, homeSource != null ? matchId(1, homeSource) : null, awaySource != null ? matchId(1, awaySource) : null, matchId(2, i + 1)],
      )
    }
    console.log('Draw acak dibuat untuk Play-off dan 16 Besar.')
  }

  if (!drawOnly) {
    const { rows: rows } = await client.query(
      'select id, round, match_no, home_player_id, away_player_id, home_source_id, away_source_id from preseason_matches order by round, match_no',
    )
    const winners = new Map()
    const score = new Map()
    for (const row of rows) {
      const homeId = row.home_player_id ?? winners.get(row.home_source_id) ?? null
      const awayId = row.away_player_id ?? winners.get(row.away_source_id) ?? null
      if (homeId == null || awayId == null) throw new Error(`Slot belum terisi untuk match id ${row.id}`)
      const [homeScore, awayScore] = randomScore()
      winners.set(row.id, homeScore > awayScore ? homeId : awayId)
      score.set(row.id, [homeScore, awayScore])
      await client.query('update preseason_matches set home_score = $1, away_score = $2 where id = $3', [homeScore, awayScore, row.id])
      const marker = homeScore > awayScore ? '>' : '<'
      console.log(`[${ROUND_NAMES[row.round]} #${row.match_no}] ${name(homeId)} ${homeScore} ${marker} ${awayScore} ${name(awayId)}`)
    }
    const finalRow = rows.find((row) => row.round === 5)
    console.log(`Juara: ${name(winners.get(finalRow.id))}`)
  }

  await client.query('commit')
} catch (error) {
  await client.query('rollback')
  throw error
} finally {
  await client.end()
}
