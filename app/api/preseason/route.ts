import { NextResponse } from 'next/server'
import { asc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { leaguePlayers, preseasonMatches } from '@/lib/db/schema'
import { getAdminSession } from '@/lib/auth'
import { CLUB_LOGOS } from '@/lib/clubs'
import {
  PRESEASON_FINAL_ROUND,
  PRESEASON_ROUNDS,
  formatPreseasonRoundDate,
  normalizePreseasonWalkover,
  resolvePreseasonBracket,
} from '@/lib/preseason'

export const dynamic = 'force-dynamic'

const MAX_SCORE = 99

function loadBracketRows() {
  return db
    .select({
      id: preseasonMatches.id,
      round: preseasonMatches.round,
      matchNo: preseasonMatches.matchNo,
      homePlayerId: preseasonMatches.homePlayerId,
      awayPlayerId: preseasonMatches.awayPlayerId,
      homeSourceId: preseasonMatches.homeSourceId,
      awaySourceId: preseasonMatches.awaySourceId,
      homeScore: preseasonMatches.homeScore,
      awayScore: preseasonMatches.awayScore,
      wo: preseasonMatches.wo,
    })
    .from(preseasonMatches)
    .orderBy(asc(preseasonMatches.round), asc(preseasonMatches.matchNo))
}

export async function GET() {
  const [players, rows] = await Promise.all([
    db.select().from(leaguePlayers).orderBy(asc(leaguePlayers.id)),
    loadBracketRows(),
  ])

  const lite = new Map(
    players.map((player) => [
      player.id,
      {
        id: player.id,
        name: player.name,
        dept: player.department,
        avatar: player.name.slice(0, 2).toUpperCase(),
        logo: CLUB_LOGOS[player.name] ?? null,
      },
    ]),
  )

  const resolved = resolvePreseasonBracket(rows)

  const rounds = PRESEASON_ROUNDS.map((meta) => ({
    round: meta.round,
    key: meta.key,
    name: meta.name,
    date: meta.date,
    dateLabel: formatPreseasonRoundDate(meta.date),
    matches: resolved
      .filter((match) => match.round === meta.round)
      .map((match) => ({
        id: match.id,
        matchNo: match.matchNo,
        home: match.homeId != null ? lite.get(match.homeId) ?? null : null,
        away: match.awayId != null ? lite.get(match.awayId) ?? null : null,
        homeScore: match.homeScore,
        awayScore: match.awayScore,
        wo: match.wo,
        winnerId: match.winnerId,
      })),
  }))

  const final = resolved.find((match) => match.round === PRESEASON_FINAL_ROUND)
  const champion = final?.winnerId != null ? lite.get(final.winnerId) ?? null : null

  return NextResponse.json({ rounds, champion })
}

function parseScore(value: unknown): number | null | 'invalid' {
  if (value === null) return null
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_SCORE) return value
  return 'invalid'
}

export async function PATCH(request: Request) {
  const session = await getAdminSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const id = Number(body?.id)
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: 'Invalid match id' }, { status: 400 })

  const rawWo = body?.wo ?? null
  const wo = rawWo === null ? null : normalizePreseasonWalkover(rawWo)
  if (rawWo !== null && !wo) {
    return NextResponse.json({ error: 'Nilai WO tidak valid.' }, { status: 400 })
  }

  let homeScore: number | null = null
  let awayScore: number | null = null
  if (!wo) {
    const parsedHome = parseScore(body?.homeScore ?? null)
    const parsedAway = parseScore(body?.awayScore ?? null)
    if (parsedHome === 'invalid' || parsedAway === 'invalid') {
      return NextResponse.json({ error: 'Skor harus bilangan bulat 0–99.' }, { status: 400 })
    }
    if ((parsedHome === null) !== (parsedAway === null)) {
      return NextResponse.json({ error: 'Isi kedua skor atau kosongkan keduanya.' }, { status: 400 })
    }
    if (parsedHome !== null && parsedHome === parsedAway) {
      return NextResponse.json({ error: 'Skor tidak boleh seri — sistem gugur butuh pemenang.' }, { status: 400 })
    }
    homeScore = parsedHome
    awayScore = parsedAway
  }

  const rows = await loadBracketRows()
  const target = rows.find((row) => row.id === id)
  if (!target) return NextResponse.json({ error: 'Match not found' }, { status: 404 })

  const before = resolvePreseasonBracket(rows)
  const targetResolved = before.find((match) => match.id === id)!
  if (targetResolved.homeId == null || targetResolved.awayId == null) {
    return NextResponse.json({ error: 'Lawan belum ditentukan untuk pertandingan ini.' }, { status: 400 })
  }

  const edited = rows.map((row) => ({ ...row }))
  const editedTarget = edited.find((row) => row.id === id)!
  editedTarget.homeScore = homeScore
  editedTarget.awayScore = awayScore
  editedTarget.wo = wo

  // When this result changes who advances, scores and walkovers already entered
  // in later rounds no longer belong to those participants, so clear them and
  // repeat until the bracket is consistent again.
  for (let pass = 0; pass <= PRESEASON_FINAL_ROUND; pass++) {
    const now = resolvePreseasonBracket(edited)
    let cleared = false
    for (const match of now) {
      if (match.round <= target.round) continue
      const row = edited.find((candidate) => candidate.id === match.id)!
      if (row.homeScore === null && row.awayScore === null && row.wo === null) continue
      const prior = before.find((candidate) => candidate.id === match.id)
      const participantsChanged =
        !prior || prior.homeId !== match.homeId || prior.awayId !== match.awayId || match.homeId == null || match.awayId == null
      if (participantsChanged) {
        row.homeScore = null
        row.awayScore = null
        row.wo = null
        cleared = true
      }
    }
    if (!cleared) break
  }

  const changed = edited.filter((row) => {
    const original = rows.find((candidate) => candidate.id === row.id)!
    return original.homeScore !== row.homeScore || original.awayScore !== row.awayScore || original.wo !== row.wo
  })

  if (changed.length > 0) {
    await db.transaction(async (tx) => {
      for (const row of changed) {
        await tx
          .update(preseasonMatches)
          .set({ homeScore: row.homeScore, awayScore: row.awayScore, wo: row.wo })
          .where(eq(preseasonMatches.id, row.id))
      }
    })
  }

  return NextResponse.json({ ok: true })
}
