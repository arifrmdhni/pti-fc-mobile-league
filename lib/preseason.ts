// Round 1 (play-off) feeds two seats of the 16-player bracket, so round numbers
// stay fixed: 1 play-off, 2 round of 16, 3 quarter-final, 4 semi-final, 5 final.
export const PRESEASON_ROUNDS = [
  { round: 1, key: 'playoff', name: 'Play-off', date: '2026-12-31' },
  { round: 2, key: 'r16', name: '16 Besar', date: '2027-01-02' },
  { round: 3, key: 'qf', name: '8 Besar', date: '2027-01-04' },
  { round: 4, key: 'sf', name: 'Semifinal', date: '2027-01-07' },
  { round: 5, key: 'final', name: 'Final', date: '2027-01-09' },
] as const

export const PRESEASON_FINAL_ROUND = 5

const roundDateFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

/** Formats a round's ISO date (YYYY-MM-DD) as e.g. "Kamis, 31 Desember 2026". */
export function formatPreseasonRoundDate(date: string): string {
  return roundDateFormatter.format(new Date(`${date}T12:00:00+07:00`))
}

export type PreseasonWalkover = 'home' | 'away'

export function normalizePreseasonWalkover(value: unknown): PreseasonWalkover | null {
  return value === 'home' || value === 'away' ? value : null
}

export type PreseasonMatchRow = {
  id: number
  round: number
  matchNo: number
  homePlayerId: number | null
  awayPlayerId: number | null
  homeSourceId: number | null
  awaySourceId: number | null
  homeScore: number | null
  awayScore: number | null
  wo: string | null
}

export type ResolvedPreseasonMatch = Omit<PreseasonMatchRow, 'wo'> & {
  wo: PreseasonWalkover | null
  homeId: number | null
  awayId: number | null
  winnerId: number | null
}

/** Fills every slot from stored seeds and upstream winners, and decides winners from walkovers or scores. */
export function resolvePreseasonBracket(rows: PreseasonMatchRow[]): ResolvedPreseasonMatch[] {
  const ordered = [...rows].sort((a, b) => a.round - b.round || a.matchNo - b.matchNo)
  const winners = new Map<number, number | null>()

  return ordered.map((row) => {
    const homeId = row.homePlayerId ?? (row.homeSourceId != null ? winners.get(row.homeSourceId) ?? null : null)
    const awayId = row.awayPlayerId ?? (row.awaySourceId != null ? winners.get(row.awaySourceId) ?? null : null)
    const wo = homeId != null && awayId != null ? normalizePreseasonWalkover(row.wo) : null
    let winnerId: number | null = null
    let homeScore = row.homeScore
    let awayScore = row.awayScore

    if (homeId != null && awayId != null && wo === 'home') {
      // Home forfeited: the away player advances 3-0, matching league walkover scoring.
      winnerId = awayId
      homeScore = 0
      awayScore = 3
    } else if (homeId != null && awayId != null && wo === 'away') {
      winnerId = homeId
      homeScore = 3
      awayScore = 0
    } else if (
      wo === null &&
      homeId != null &&
      awayId != null &&
      row.homeScore != null &&
      row.awayScore != null &&
      row.homeScore !== row.awayScore
    ) {
      winnerId = row.homeScore > row.awayScore ? homeId : awayId
    }

    winners.set(row.id, winnerId)
    return { ...row, wo, homeScore, awayScore, homeId, awayId, winnerId }
  })
}
