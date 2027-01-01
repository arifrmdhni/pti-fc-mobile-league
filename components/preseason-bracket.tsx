'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import useSWR from 'swr'
import { CalendarDays, CircleDot, Pencil, ScrollText, Shuffle, Swords, Trophy, X } from 'lucide-react'
import { PreseasonRulesDialog } from '@/components/preseason-rules-dialog'

export type PlayerLite = { id: number; name: string; dept: string; avatar: string; logo: string | null }
export type BracketMatch = {
  id: number
  matchNo: number
  home: PlayerLite | null
  away: PlayerLite | null
  homeScore: number | null
  awayScore: number | null
  wo: 'home' | 'away' | null
  winnerId: number | null
}
export type BracketRound = { round: number; key: string; name: string; date: string; dateLabel: string; matches: BracketMatch[] }
export type PreseasonData = { rounds: BracketRound[]; champion: PlayerLite | null }

const fetcher = (url: string) => fetch(url).then((response) => response.json())

// Geometry of the bracket canvas (px). Rows belong to the 8 matches of the
// round of 16; later rounds centre between their two feeders, so every centre
// is derived from the round-of-16 rhythm.
const CARD_H = 62
const ROW_H = 78
const ROW_CENTER = ROW_H / 2
const BRACKET_H = ROW_H * 8

function matchCenter(round: number, matchNo: number): number {
  if (round === 1) return matchNo === 1 ? ROW_CENTER : ROW_CENTER + ROW_H * 7
  const scale = 2 ** (round - 2)
  return ROW_CENTER * scale + ROW_H * scale * (matchNo - 1)
}

type Segment = { left: string; top: number; width: string | number; height: number }

const colStart = (column: number) => `calc(${column} * var(--col-w) + ${column} * var(--col-gap))`
const colRight = (column: number) => `calc(${column + 1} * var(--col-w) + ${column} * var(--col-gap))`
const colMid = (column: number) => `calc(${column + 1} * var(--col-w) + ${column + 0.5} * var(--col-gap))`
const HALF_GAP = 'calc(var(--col-gap) / 2)'
const FINAL_ROUND = 5
// Five rounds plus one result column for the champion.
const COLUMN_COUNT = 6
const CHAMPION_COLUMN = COLUMN_COUNT - 1

function buildConnectors(rounds: BracketRound[]): Segment[] {
  const segments: Segment[] = []

  for (const match of rounds.find((round) => round.round === 1)?.matches ?? []) {
    const y = matchCenter(1, match.matchNo)
    segments.push({ left: colRight(0), top: y - 0.5, width: 'var(--col-gap)', height: 1 })
  }

  for (const round of [2, 3, 4]) {
    const next = rounds.find((candidate) => candidate.round === round + 1)
    if (!next) continue
    const feederColumn = round - 1
    for (const match of next.matches) {
      const y1 = matchCenter(round, match.matchNo * 2 - 1)
      const y2 = matchCenter(round, match.matchNo * 2)
      const yMid = matchCenter(round + 1, match.matchNo)
      segments.push(
        { left: colRight(feederColumn), top: y1 - 0.5, width: HALF_GAP, height: 1 },
        { left: colRight(feederColumn), top: y2 - 0.5, width: HALF_GAP, height: 1 },
        { left: colMid(feederColumn), top: y1, width: 1, height: y2 - y1 },
        { left: colMid(feederColumn), top: yMid - 0.5, width: HALF_GAP, height: 1 },
      )
    }
  }

  for (const match of rounds.find((round) => round.round === FINAL_ROUND)?.matches ?? []) {
    const y = matchCenter(FINAL_ROUND, match.matchNo)
    segments.push({ left: colRight(FINAL_ROUND - 1), top: y - 0.5, width: 'var(--col-gap)', height: 1 })
  }

  return segments
}

function TeamBadge({ player, size = 'size-5' }: { player: PlayerLite | null; size?: string }) {
  if (!player) return <span aria-hidden="true" className={`${size} shrink-0 rounded-full border border-dashed border-white/15`} />
  return (
    <span className={`grid ${size} shrink-0 place-items-center overflow-hidden rounded-full bg-[#263640] text-[9px] font-black text-[#b6e640]`}>
      {player.logo ? <img src={player.logo} alt="" className="size-full object-contain" /> : player.avatar}
    </span>
  )
}

function PlayerRow({
  player,
  score,
  state,
  wo = false,
}: {
  player: PlayerLite | null
  score: number | null
  state: 'win' | 'lose' | 'idle'
  wo?: boolean
}) {
  const tone =
    state === 'win' ? 'bg-[#b6e640]/12 text-[#b6e640]' : state === 'lose' ? 'text-white/35' : player ? 'text-white/85' : 'text-white/30'
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 ${tone}`}>
      <TeamBadge player={player} />
      <span className={`min-w-0 flex-1 truncate text-xs leading-none ${player ? 'font-semibold' : 'italic'} ${wo ? 'line-through decoration-white/30' : ''}`}>
        {player ? player.name : 'TBD'}
      </span>
      {wo ? (
        <span className="w-6 shrink-0 text-center text-[9px] font-black uppercase tracking-wide text-red-300">WO</span>
      ) : (
        <span className={`w-6 shrink-0 text-center text-xs font-black tabular-nums ${score == null ? 'text-white/25' : ''}`}>
          {score ?? '–'}
        </span>
      )}
    </div>
  )
}

function rowState(match: BracketMatch, player: PlayerLite | null): 'win' | 'lose' | 'idle' {
  if (!player || match.winnerId == null) return 'idle'
  return player.id === match.winnerId ? 'win' : 'lose'
}

function MatchCard({
  match,
  roundNumber,
  editable,
  onEdit,
}: {
  match: BracketMatch
  roundNumber: number
  editable: boolean
  onEdit: () => void
}) {
  const column = roundNumber - 1
  const decided = match.winnerId != null
  const isFinal = roundNumber === 5
  const style = {
    left: colStart(column),
    top: matchCenter(roundNumber, match.matchNo) - CARD_H / 2,
    width: 'var(--col-w)',
    height: CARD_H,
  }
  const card = (
    <div
      className={`flex h-full w-full flex-col gap-0.5 rounded-lg border bg-[#0d151d] p-1 ${
        isFinal ? 'border-[#b6e640]/30' : decided ? 'border-white/12' : 'border-white/8'
      } ${editable ? 'transition group-hover:border-[#b6e640]/50 group-focus-visible:border-[#b6e640]/60' : ''}`}
    >
      <PlayerRow player={match.home} score={match.homeScore} state={rowState(match, match.home)} wo={match.wo === 'home'} />
      <PlayerRow player={match.away} score={match.awayScore} state={rowState(match, match.away)} wo={match.wo === 'away'} />
    </div>
  )

  if (!editable) {
    return (
      <div className="absolute" style={style}>
        {card}
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={onEdit}
      aria-label={`Isi skor ${match.home!.name} vs ${match.away!.name}`}
      className="group absolute cursor-pointer rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#b6e640]/60"
      style={style}
    >
      {card}
    </button>
  )
}

function ChampionCard({ champion }: { champion: PlayerLite | null }) {
  const style = {
    left: colStart(CHAMPION_COLUMN),
    top: matchCenter(FINAL_ROUND, 1) - CARD_H / 2,
    width: 'var(--col-w)',
    height: CARD_H,
  }
  return (
    <div className="absolute" style={style}>
      <div
        className={`flex h-full w-full items-center gap-2 rounded-lg border p-2 ${
          champion ? 'border-[#b6e640]/50 bg-[#b6e640]/10' : 'border-dashed border-white/12 bg-[#0d151d]'
        }`}
      >
        <span
          className={`grid size-8 shrink-0 place-items-center rounded-full ${
            champion ? 'bg-[#b6e640] text-[#0b1118]' : 'bg-white/5 text-white/25'
          }`}
        >
          <Trophy size={15} strokeWidth={2.5} />
        </span>
        <div className="min-w-0">
          <p className={`text-[9px] font-bold uppercase tracking-wider ${champion ? 'text-[#b6e640]' : 'text-white/30'}`}>
            Juara
          </p>
          <p className={`truncate text-xs ${champion ? 'font-bold text-white' : 'italic text-white/25'}`}>
            {champion ? champion.name : 'TBD'}
          </p>
        </div>
      </div>
    </div>
  )
}

  function ScoreDialog({
  match,
  roundName,
  onClose,
  onSaved,
  onUnauthorized,
  }: {
  match: BracketMatch
  roundName: string
  onClose: () => void
  onSaved: () => Promise<unknown>
  onUnauthorized: () => void
}) {
  const hasResult = (match.homeScore != null && match.awayScore != null) || match.wo != null
  const [home, setHome] = useState(match.wo == null && match.homeScore != null ? String(match.homeScore) : '')
  const [away, setAway] = useState(match.wo == null && match.awayScore != null ? String(match.awayScore) : '')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const homeRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const focusTimer = setTimeout(() => homeRef.current?.focus(), 0)
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  async function send(payload: { homeScore: number | null; awayScore: number | null; wo: 'home' | 'away' | null }) {
    setPending(true)
    setError(null)
    try {
      const response = await fetch('/api/preseason', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: match.id, ...payload }),
      })
      if (response.status === 401) {
        onUnauthorized()
        return
      }
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null
        setError(data?.error ?? 'Gagal menyimpan skor.')
        return
      }
      await onSaved()
      onClose()
    } catch {
      setError('Tidak bisa menghubungi server.')
    } finally {
      setPending(false)
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const homeText = home.trim()
    const awayText = away.trim()
    if (homeText === '' || awayText === '') {
      setError('Isi skor kedua pemain.')
      return
    }
    const h = Number(homeText)
    const a = Number(awayText)
    if (!Number.isInteger(h) || !Number.isInteger(a) || h < 0 || a < 0 || h > 99 || a > 99) {
      setError('Skor harus bilangan bulat 0–99.')
      return
    }
    if (h === a) {
      setError('Skor tidak boleh seri — sistem gugur butuh pemenang.')
      return
    }
    await send({ homeScore: h, awayScore: a, wo: null })
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="preseason-score-title"
        className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl border border-white/10 bg-[#0d151d] p-6 shadow-2xl"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="grid size-9 place-items-center rounded-xl bg-[#b6e640]/15 text-[#b6e640]">
              <Swords size={17} />
            </div>
            <div>
              <h2 id="preseason-score-title" className="text-sm font-bold">
                {roundName} · Laga #{match.matchNo}
              </h2>
              <p className="text-[11px] text-white/40">Pemenang otomatis maju ke babak berikutnya.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg p-1 text-white/40 transition hover:text-white">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3">
            <label className="block min-w-0">
              <span className="flex min-w-0 items-center gap-1.5">
                <TeamBadge player={match.home} size="size-6" />
                <span className="truncate text-[11px] font-semibold text-white/70">{match.home!.name}</span>
              </span>
              <input
                ref={homeRef}
                value={home}
                onChange={(event) => setHome(event.target.value)}
                type="number"
                inputMode="numeric"
                min={0}
                max={99}
                aria-label={`Skor ${match.home!.name}`}
                className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-center text-lg font-black outline-none focus:border-[#b6e640]/50"
              />
            </label>
            <span className="pb-2.5 text-[10px] font-bold uppercase tracking-wider text-white/25">vs</span>
            <label className="block min-w-0">
              <span className="flex min-w-0 items-center gap-1.5">
                <TeamBadge player={match.away} size="size-6" />
                <span className="truncate text-[11px] font-semibold text-white/70">{match.away!.name}</span>
              </span>
              <input
                value={away}
                onChange={(event) => setAway(event.target.value)}
                type="number"
                inputMode="numeric"
                min={0}
                max={99}
                aria-label={`Skor ${match.away!.name}`}
                className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-center text-lg font-black outline-none focus:border-[#b6e640]/50"
              />
            </label>
          </div>

          <div className="rounded-lg border border-white/8 bg-white/[.03] p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-white/40">Walkover (WO)</p>
            <p className="mt-1 text-[11px] leading-relaxed text-white/45">
              Pilih pemain yang tidak hadir. Lawannya otomatis lolos ke babak berikutnya.
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              {(['home', 'away'] as const).map((side) => {
                const player = side === 'home' ? match.home! : match.away!
                const selected = match.wo === side
                return (
                  <button
                    key={side}
                    type="button"
                    onClick={() => send({ homeScore: null, awayScore: null, wo: side })}
                    disabled={pending}
                    aria-pressed={selected}
                    aria-label={`Tandai ${player.name} WO (tidak hadir)`}
                    className={`flex min-w-0 items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-bold transition disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300/50 ${
                      selected
                        ? 'border-red-400/50 bg-red-400/15 text-red-200'
                        : 'border-white/10 bg-white/5 text-white/65 hover:border-red-400/40 hover:text-red-200'
                    }`}
                  >
                    <span className="min-w-0 truncate">{player.name}</span>
                    <span className="shrink-0 text-[9px] font-black uppercase tracking-wider">WO</span>
                  </button>
                )
              })}
            </div>
          </div>

          {error && <p className="rounded-lg border border-red-400/20 bg-red-400/10 px-3 py-2 text-[11px] text-red-200">{error}</p>}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="flex-1 rounded-lg border border-white/10 py-2 text-xs font-bold text-white/60 transition hover:text-white disabled:opacity-60"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={pending}
              className="flex-[2] rounded-lg bg-[#b6e640] py-2 text-xs font-black uppercase tracking-wider text-[#0b1118] transition disabled:opacity-60"
            >
              {pending ? 'Menyimpan…' : 'Simpan skor'}
            </button>
          </div>

          {hasResult && (
            <button
              type="button"
              onClick={() => send({ homeScore: null, awayScore: null, wo: null })}
              disabled={pending}
              className="w-full text-center text-[11px] font-semibold text-white/40 underline-offset-2 transition hover:text-red-300 hover:underline disabled:opacity-60"
            >
              Hapus hasil laga ini
            </button>
          )}
        </form>
      </div>
    </div>
  )
}

function DrawDialog({
  onClose,
  onDone,
  onUnauthorized,
}: {
  onClose: () => void
  onDone: () => Promise<unknown>
  onUnauthorized: () => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  async function redraw() {
    setPending(true)
    setError(null)
    try {
      const response = await fetch('/api/preseason/draw', { method: 'POST' })
      if (response.status === 401) {
        onUnauthorized()
        return
      }
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null
        setError(data?.error ?? 'Gagal mengundi ulang bracket.')
        return
      }
      await onDone()
      onClose()
    } catch {
      setError('Tidak bisa menghubungi server.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="preseason-draw-title"
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0d151d] p-6 shadow-2xl"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="grid size-9 place-items-center rounded-xl bg-[#b6e640]/15 text-[#b6e640]">
              <Shuffle size={17} />
            </div>
            <div>
              <h2 id="preseason-draw-title" className="text-sm font-bold">
                Undi ulang bracket?
              </h2>
              <p className="text-[11px] text-white/40">Play-off &amp; 16 Besar</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg p-1 text-white/40 transition hover:text-white">
            <X size={16} />
          </button>
        </div>

        <p className="mb-5 text-xs leading-relaxed text-white/55">
          Semua 18 pemain diundi ulang secara acak untuk Play-off dan 16 Besar.{' '}
          <span className="font-semibold text-white/80">Semua skor dan hasil yang sudah tersimpan akan dihapus.</span>
        </p>

        {error && <p className="mb-4 rounded-lg border border-red-400/20 bg-red-400/10 px-3 py-2 text-[11px] text-red-200">{error}</p>}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="flex-1 rounded-lg border border-white/10 py-2 text-xs font-bold text-white/60 transition hover:text-white disabled:opacity-60"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={redraw}
            disabled={pending}
            className="flex-[2] rounded-lg bg-[#b6e640] py-2 text-xs font-black uppercase tracking-wider text-[#0b1118] transition disabled:opacity-60"
          >
            {pending ? 'Mengundi…' : 'Undi ulang'}
          </button>
        </div>
      </div>
    </div>
  )
}

const RULES_SEEN_KEY = 'pti-preseason-rules-seen'

export function PreseasonBracket({
  admin,
  onUnauthorized,
}: {
  admin: boolean
  onUnauthorized?: () => void
}) {
  const { data, error, isLoading, mutate } = useSWR<PreseasonData>('/api/preseason', fetcher)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [drawOpen, setDrawOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const connectors = useMemo(() => (data ? buildConnectors(data.rounds) : []), [data])

  useEffect(() => {
    if (isLoading || !data) return
    try {
      if (window.localStorage.getItem(RULES_SEEN_KEY)) return
      window.localStorage.setItem(RULES_SEEN_KEY, '1')
    } catch {
      // Storage unavailable: fall back to showing the rules on each visit.
    }
    setRulesOpen(true)
  }, [isLoading, data])

  const handleUnauthorized = () => {
    setEditingId(null)
    setDrawOpen(false)
    onUnauthorized?.()
  }

  if (isLoading) {
    return <div className="rounded-xl border border-white/8 bg-[#0d151d] p-8 text-sm text-white/55">Loading bracket...</div>
  }
  if (error || !data) {
    return <div className="rounded-xl border border-red-400/20 bg-red-400/5 p-8 text-sm text-red-200">Unable to load the pre-season bracket.</div>
  }

  const allMatches = data.rounds.flatMap((round) => round.matches)
  if (allMatches.length === 0) {
    return (
      <div className="rounded-xl border border-white/8 bg-[#0d151d] p-10 text-center">
        <div className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-white/5 text-white/40">
          <Trophy size={19} />
        </div>
        <h3 className="text-lg font-bold">Bracket pra-musim belum tersedia</h3>
        <p className="mt-1 text-sm text-white/45">Jalankan seed bracket untuk membuat bagan sistem gugur.</p>
      </div>
    )
  }

  const completed = allMatches.filter((match) => match.winnerId != null).length
  const finalRound = data.rounds.find((round) => round.round === FINAL_ROUND) ?? data.rounds[data.rounds.length - 1]
  const editing = editingId != null
    ? data.rounds.flatMap((round) => round.matches.map((match) => ({ match, roundName: round.name }))).find((entry) => entry.match.id === editingId) ?? null
    : null

  return (
    <div>
      <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-1 text-[10px] font-bold uppercase tracking-[.2em] text-[#b6e640]">Pre-season tournament</p>
          <h3 className="text-xl font-bold">
            Pra-Musim <span className="font-normal text-white/35">/ Knockout Bracket</span>
          </h3>
          <p className="mt-1 text-xs text-white/45">Sistem gugur 18 pemain — pemenang setiap laga otomatis maju ke babak berikutnya.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white/70 transition hover:border-[#b6e640]/50 hover:text-[#b6e640] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6e640]/60"
          >
            <ScrollText size={12} />
            Rule Pertandingan
          </button>
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white/55">
            <CircleDot size={12} className="text-[#b6e640]" />
            {completed} / {allMatches.length} laga selesai
          </span>
          {admin && (
            <button
              type="button"
              onClick={() => setDrawOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-[#b6e640]/40 bg-[#b6e640]/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#b6e640] transition hover:bg-[#b6e640]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6e640]/60"
            >
              <Shuffle size={12} />
              Undi ulang pemain
            </button>
          )}
        </div>
      </div>

      {data.champion && (
        <div className="mb-5 flex items-center gap-4 rounded-xl border border-[#b6e640]/30 bg-[#b6e640]/8 p-4 sm:p-5">
          <div className="grid size-11 shrink-0 place-items-center rounded-full bg-[#b6e640] text-[#0b1118]">
            <Trophy size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#b6e640]">Juara Pra-Musim</p>
            <p className="truncate text-lg font-black tracking-tight">{data.champion.name}</p>
          </div>
          <TeamBadge player={data.champion} size="size-10" />
        </div>
      )}

      {admin && (
        <p className="mb-3 flex items-center gap-2 text-[11px] text-white/45">
          <Pencil size={12} className="text-[#b6e640]" />
          Mode admin: klik kartu pertandingan untuk mengisi skor atau menandai WO.
        </p>
      )}

      <ol className="mb-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {data.rounds.map((round) => (
          <li key={round.key} className="rounded-lg border border-white/8 bg-[#0d151d] px-3 py-2.5">
            <p className="truncate text-[10px] font-bold uppercase tracking-[.16em] text-[#b6e640]">{round.name}</p>
            <p className="mt-1 flex items-start gap-1.5 text-xs font-semibold leading-snug text-white/85">
              <CalendarDays size={12} className="mt-0.5 shrink-0 text-white/35" />
              <span>{round.dateLabel}</span>
            </p>
          </li>
        ))}
      </ol>

      <div className="rounded-xl border border-white/8 bg-[#0d151d] p-4 md:p-6">
        <div className="overflow-x-auto pb-1">
          <div
            className="mx-auto [--col-gap:24px] [--col-w:148px] xl:[--col-w:170px]"
            style={{ width: `calc(${COLUMN_COUNT} * var(--col-w) + ${COLUMN_COUNT - 1} * var(--col-gap))` }}
          >
            <div
              className="grid pb-4"
              style={{ gridTemplateColumns: `repeat(${COLUMN_COUNT}, var(--col-w))`, columnGap: 'var(--col-gap)' }}
            >
              {data.rounds.map((round) => {
                const done = round.matches.filter((match) => match.winnerId != null).length
                return (
                  <div key={round.key} className="min-w-0">
                    <p className="truncate text-[10px] font-bold uppercase tracking-[.16em] text-white/40">{round.name}</p>
                    <p className="mt-0.5 text-[10px] leading-snug text-white/50">{round.dateLabel}</p>
                    <p className="mt-0.5 text-[10px] text-white/25">
                      {done > 0 ? `${done}/${round.matches.length} selesai` : `${round.matches.length} laga`}
                    </p>
                  </div>
                )
              })}
              <div className="min-w-0">
                <p className="truncate text-[10px] font-bold uppercase tracking-[.16em] text-white/40">Juara</p>
                <p className="mt-0.5 text-[10px] leading-snug text-white/50">{finalRound.dateLabel}</p>
                <p className="mt-0.5 text-[10px] text-white/25">{data.champion ? 'Final selesai' : 'Menunggu final'}</p>
              </div>
            </div>

            <div className="relative" style={{ height: BRACKET_H }}>
              {connectors.map((segment, index) => (
                <span
                  key={index}
                  aria-hidden="true"
                  className="absolute bg-white/10"
                  style={{ left: segment.left, top: segment.top, width: segment.width, height: segment.height }}
                />
              ))}
              {data.rounds.map((round) =>
                round.matches.map((match) => (
                  <MatchCard
                    key={match.id}
                    match={match}
                    roundNumber={round.round}
                    editable={admin && match.home != null && match.away != null}
                    onEdit={() => setEditingId(match.id)}
                  />
                )),
              )}
              <ChampionCard champion={data.champion} />
            </div>
          </div>
        </div>
        <p className="mt-3 text-[10px] text-white/30 min-[1140px]:hidden">Geser ke samping untuk melihat seluruh bracket.</p>
      </div>

      {editing && (
        <ScoreDialog
          key={editing.match.id}
          match={editing.match}
          roundName={editing.roundName}
  onClose={() => setEditingId(null)}
  onSaved={() => mutate()}
  onUnauthorized={handleUnauthorized}
  />
      )}

      {drawOpen && (
        <DrawDialog
          onClose={() => setDrawOpen(false)}
          onDone={() => mutate()}
          onUnauthorized={handleUnauthorized}
        />
      )}

      <PreseasonRulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  )
}
