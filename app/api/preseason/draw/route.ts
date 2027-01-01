import { NextResponse } from 'next/server'
import { randomInt } from 'node:crypto'
import { asc, desc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { leaguePlayers, preseasonMatches } from '@/lib/db/schema'
import { getAdminSession } from '@/lib/auth'

export const dynamic = 'force-dynamic'

type Slot = number | null

function shuffled<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

// Redraws the pre-season bracket: the four players drawn first enter the
// play-off, the other fourteen fill the round of 16 around the two play-off
// winners (match 1 and match 2). Every score is cleared because the draw
// replaces the participants of the matches that already have results.
export async function POST() {
  const session = await getAdminSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const [players, rows] = await Promise.all([
    db
      .select({ id: leaguePlayers.id })
      .from(leaguePlayers)
      .orderBy(desc(leaguePlayers.ovr), asc(leaguePlayers.id)),
    db
      .select({ id: preseasonMatches.id, round: preseasonMatches.round, matchNo: preseasonMatches.matchNo })
      .from(preseasonMatches),
  ])

  if (players.length !== 18 || rows.length === 0) {
    return NextResponse.json({ error: 'Bracket pra-musim belum di-seed.' }, { status: 409 })
  }

  const matchId = (round: number, matchNo: number) =>
    rows.find((row) => row.round === round && row.matchNo === matchNo)?.id ?? null
  const playOffId = [matchId(1, 1), matchId(1, 2)]
  const r16Ids = Array.from({ length: 8 }, (_, index) => matchId(2, index + 1))
  if (playOffId.some((id) => id == null) || r16Ids.some((id) => id == null)) {
    return NextResponse.json({ error: 'Struktur bracket pra-musim tidak lengkap.' }, { status: 409 })
  }

  const draw = shuffled(players.map((player) => player.id))
  const playIn: [number, number][] = [
    [draw[0], draw[1]],
    [draw[2], draw[3]],
  ]
  // [home player, away player, home play-off source matchNo, away play-off source matchNo]
  const r16Pairs: [Slot, Slot, Slot, Slot][] = [
    [draw[4], null, null, 1],
    [draw[5], draw[6], null, null],
    [draw[7], draw[8], null, null],
    [draw[9], draw[10], null, null],
    [draw[11], draw[12], null, null],
    [draw[13], draw[14], null, null],
    [draw[15], draw[16], null, null],
    [draw[17], null, null, 2],
  ]

  await db.transaction(async (tx) => {
    await tx.update(preseasonMatches).set({ homeScore: null, awayScore: null, wo: null })

    for (let i = 0; i < playIn.length; i++) {
      await tx
        .update(preseasonMatches)
        .set({ homePlayerId: playIn[i][0], awayPlayerId: playIn[i][1], homeSourceId: null, awaySourceId: null })
        .where(eq(preseasonMatches.id, playOffId[i]!))
    }

    for (let i = 0; i < r16Pairs.length; i++) {
      const [home, away, homeSourceNo, awaySourceNo] = r16Pairs[i]
      await tx
        .update(preseasonMatches)
        .set({
          homePlayerId: home,
          awayPlayerId: away,
          homeSourceId: homeSourceNo != null ? playOffId[homeSourceNo - 1]! : null,
          awaySourceId: awaySourceNo != null ? playOffId[awaySourceNo - 1]! : null,
        })
        .where(eq(preseasonMatches.id, r16Ids[i]!))
    }
  })

  return NextResponse.json({ ok: true })
}
