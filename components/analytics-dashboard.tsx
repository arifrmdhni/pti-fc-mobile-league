'use client'

import { useEffect, useState } from 'react'
import useSWR from 'swr'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { Activity, CalendarDays, Eye, Shield, TrendingDown, TrendingUp, Users } from 'lucide-react'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'

type AnalyticsOverview = {
  range: number
  generatedAt: string
  totals: { views: number; visitors: number; sessions: number; tabViews: number; avgTabsPerVisit: number }
  previous: { views: number; visitors: number; sessions: number }
  today: { views: number; visitors: number }
  daily: { date: string; views: number; visitors: number }[]
  tabs: { name: string; views: number }[]
  sources: { name: string; views: number }[]
  devices: { name: string; views: number }[]
  browsers: { name: string; views: number }[]
  recent: {
    type: string
    path: string
    device: string
    browser: string
    country: string | null
    referrer: string
    at: string
  }[]
}

const RANGES = [
  { value: 7, label: '7 hari' },
  { value: 14, label: '14 hari' },
  { value: 30, label: '30 hari' },
  { value: 90, label: '90 hari' },
]

const chartConfig = {
  views: { label: 'Kunjungan', color: 'var(--chart-1)' },
  visitors: { label: 'Pengunjung unik', color: 'var(--chart-2)' },
} satisfies ChartConfig

const DEVICE_STYLES: Record<string, { bar: string; dot: string }> = {
  Desktop: { bar: 'bg-[#b6e640]', dot: 'bg-[#b6e640]' },
  Mobile: { bar: 'bg-[#8fb6c9]', dot: 'bg-[#8fb6c9]' },
  Tablet: { bar: 'bg-[#4c7a8c]', dot: 'bg-[#4c7a8c]' },
}

const COUNTRY_NAMES: Record<string, string> = {
  ID: 'Indonesia',
  SG: 'Singapura',
  MY: 'Malaysia',
  JP: 'Jepang',
  AU: 'Australia',
  NL: 'Belanda',
  US: 'Amerika Serikat',
  GB: 'Inggris',
}

class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function fetchAnalytics(url: string): Promise<AnalyticsOverview> {
  const response = await fetch(url)
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new ApiError(response.status, payload?.error ?? 'Gagal memuat data analitik')
  return payload as AnalyticsOverview
}

const numberFormat = new Intl.NumberFormat('id-ID')
function formatNumber(value: number) {
  return numberFormat.format(value)
}

function sharePercent(value: number, total: number) {
  if (!total) return 0
  return Math.round((value / total) * 100)
}

function dayLabel(date: string) {
  return new Date(`${date}T12:00:00+07:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Jakarta',
  })
}

function fullDayLabel(date: string) {
  return new Date(`${date}T12:00:00+07:00`).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  })
}

function timeAgo(iso: string) {
  const elapsed = Math.max(0, Date.now() - new Date(iso).getTime())
  const minutes = Math.floor(elapsed / 60_000)
  if (minutes < 1) return 'baru saja'
  if (minutes < 60) return `${minutes} mnt lalu`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} jam lalu`
  return `${Math.floor(hours / 24)} hari lalu`
}

export function AnalyticsDashboard({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [range, setRange] = useState(7)
  const { data, error, isLoading } = useSWR<AnalyticsOverview, ApiError>(
    `/api/analytics?range=${range}`,
    fetchAnalytics,
    { refreshInterval: 30_000, keepPreviousData: true, revalidateOnFocus: true },
  )

  useEffect(() => {
    if (error?.status === 401) onUnauthorized()
  }, [error, onUnauthorized])

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-5 md:flex-row md:items-end">
        <div>
          <p className="mb-1.5 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.2em] text-[#b6e640]">
            <span className="relative flex size-1.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#b6e640] opacity-60" />
              <span className="relative inline-flex size-1.5 rounded-full bg-[#b6e640]" />
            </span>
            Admin · Live
          </p>
          <h2 className="text-2xl font-black tracking-tight text-[#edf3f0] md:text-3xl">Analitik Website</h2>
          <p className="mt-1 text-sm text-white/45">
            Kunjungan dan perilaku pengunjung, tercatat langsung di database situs.
          </p>
        </div>
        <div
          role="group"
          aria-label="Rentang waktu"
          className="inline-flex self-start rounded-lg border border-white/10 bg-white/[.03] p-1 md:self-auto"
        >
          {RANGES.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={range === option.value}
              onClick={() => setRange(option.value)}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                range === option.value ? 'bg-[#b6e640] text-[#0b1118]' : 'text-white/50 hover:text-white'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading && !data ? (
        <DashboardSkeleton />
      ) : !data ? (
        <div className="rounded-xl border border-red-400/20 bg-red-400/5 p-8 text-sm text-red-200">
          Gagal memuat data analitik. Coba muat ulang halaman.
        </div>
      ) : (
        <DashboardBody data={data} />
      )}

      <p className="flex items-start gap-2 text-[11px] leading-relaxed text-white/35">
        <Shield size={13} className="mt-0.5 shrink-0 text-white/30" />
        <span>
          Pengunjung unik dihitung per hari dari hash anonim tanpa menyimpan IP atau cookie iklan. Kunjungan admin yang
          sedang login tidak dicatat. Zona waktu: WIB (Asia/Jakarta).
        </span>
      </p>
    </div>
  )
}

function DashboardBody({ data }: { data: AnalyticsOverview }) {
  const hasTraffic = data.totals.views > 0
  const deviceTotal = data.devices.reduce((sum, item) => sum + item.views, 0)
  const maxTab = Math.max(1, ...data.tabs.map((item) => item.views))

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi
          label="Kunjungan"
          value={data.totals.views}
          icon={<Eye size={16} />}
          delta={{ current: data.totals.views, previous: data.previous.views }}
          hint="vs periode sebelumnya"
        />
        <Kpi
          label="Pengunjung unik"
          value={data.totals.visitors}
          icon={<Users size={16} />}
          delta={{ current: data.totals.visitors, previous: data.previous.visitors }}
          hint="vs periode sebelumnya"
        />
        <Kpi
          label="Sesi"
          value={data.totals.sessions}
          icon={<Activity size={16} />}
          delta={{ current: data.totals.sessions, previous: data.previous.sessions }}
          hint="vs periode sebelumnya"
        />
        <Kpi
          label="Hari ini"
          value={data.today.views}
          icon={<CalendarDays size={16} />}
          hint={`${formatNumber(data.today.visitors)} pengunjung unik`}
        />
      </div>

      {!hasTraffic ? (
        <EmptyState days={data.range} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="min-w-0 space-y-4 lg:col-span-2">
            <Panel
              title="Trafik harian"
              description={`${formatNumber(data.totals.views)} kunjungan dalam ${data.range} hari terakhir`}
            >
              <div className="mb-4 flex flex-wrap items-center gap-4 text-[11px] text-white/50">
                <span className="flex items-center gap-1.5">
                  <i className="h-0.5 w-4 rounded-full bg-[#b6e640]" />
                  Kunjungan
                </span>
                <span className="flex items-center gap-1.5">
                  <i className="w-4 border-t border-dashed border-[#8fb6c9]" />
                  Pengunjung unik
                </span>
              </div>
              <ChartContainer config={chartConfig} className="aspect-auto h-[240px] w-full">
                <AreaChart data={data.daily} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id="fillViews" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--color-views)" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="var(--color-views)" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={10}
                    minTickGap={28}
                    tick={{ fill: 'rgba(255,255,255,0.42)', fontSize: 11 }}
                    tickFormatter={(value) => dayLabel(String(value))}
                  />
                  <YAxis
                    width={34}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    tick={{ fill: 'rgba(255,255,255,0.42)', fontSize: 11 }}
                  />
                  <ChartTooltip
                    cursor={false}
                    content={
                      <ChartTooltipContent
                        indicator="line"
                        labelFormatter={(value) => fullDayLabel(String(value))}
                      />
                    }
                  />
                  <Area
                    dataKey="views"
                    type="monotone"
                    stroke="var(--color-views)"
                    strokeWidth={2}
                    fill="url(#fillViews)"
                    dot={false}
                    activeDot={{ r: 3 }}
                  />
                  <Area
                    dataKey="visitors"
                    type="monotone"
                    stroke="var(--color-visitors)"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    fill="transparent"
                    dot={false}
                    activeDot={{ r: 3 }}
                  />
                </AreaChart>
              </ChartContainer>
            </Panel>

            <Panel title="Kunjungan terbaru" description="8 kunjungan terakhir ke situs">
              {data.recent.length === 0 ? (
                <p className="text-xs text-white/35">Belum ada kunjungan tercatat.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/8 text-[10px] uppercase tracking-wider text-white/35">
                        <th className="pb-2.5 pr-3 font-bold">Waktu</th>
                        <th className="pb-2.5 pr-3 font-bold">Halaman</th>
                        <th className="pb-2.5 pr-3 font-bold">Perangkat</th>
                        <th className="pb-2.5 pr-3 font-bold">Browser</th>
                        <th className="pb-2.5 pr-3 font-bold">Sumber</th>
                        <th className="pb-2.5 font-bold">Negara</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[.05]">
                      {data.recent.map((visit, index) => (
                        <tr key={`${visit.at}-${index}`} className="text-white/65">
                          <td className="whitespace-nowrap py-3 pr-3 tabular-nums text-white/40">
                            {timeAgo(visit.at)}
                          </td>
                          <td className="whitespace-nowrap py-3 pr-3">
                            <span className="flex items-center gap-2 font-semibold text-white">
                              <i className="size-1.5 shrink-0 rounded-full bg-[#b6e640]" />
                              {visit.path === '/' ? 'Beranda' : visit.path}
                            </span>
                          </td>
                          <td className="whitespace-nowrap py-3 pr-3">{visit.device}</td>
                          <td className="whitespace-nowrap py-3 pr-3">{visit.browser}</td>
                          <td className="whitespace-nowrap py-3 pr-3">{visit.referrer}</td>
                          <td className="whitespace-nowrap py-3">
                            {visit.country ? (COUNTRY_NAMES[visit.country] ?? visit.country) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>

          <div className="min-w-0 space-y-4">
            <Panel
              title="Tab terpopuler"
              description={`${formatNumber(data.totals.tabViews)} perpindahan tab · rata-rata ${data.totals.avgTabsPerVisit.toLocaleString('id-ID')} per kunjungan`}
            >
              {data.tabs.length === 0 ? (
                <p className="text-xs text-white/35">Belum ada data tab.</p>
              ) : (
                <ul className="space-y-3.5">
                  {data.tabs.map((tab) => (
                    <li key={tab.name}>
                      <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                        <span className="truncate text-white/70">{tab.name}</span>
                        <span className="shrink-0 font-bold tabular-nums text-white">{formatNumber(tab.views)}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/[.06]">
                        <div
                          className="h-full rounded-full bg-[#b6e640]"
                          style={{ width: `${Math.max(4, (tab.views / maxTab) * 100)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Sumber trafik" description="Dari mana pengunjung datang">
              {data.sources.length === 0 ? (
                <p className="text-xs text-white/35">Belum ada data sumber.</p>
              ) : (
                <ul className="space-y-2.5">
                  {data.sources.map((source) => (
                    <li key={source.name} className="flex items-center gap-2 text-xs">
                      <i className="size-1.5 shrink-0 rounded-full bg-[#b6e640]/70" />
                      <span className="min-w-0 flex-1 truncate text-white/70">{source.name}</span>
                      <span className="font-bold tabular-nums text-white">{formatNumber(source.views)}</span>
                      <span className="w-9 text-right tabular-nums text-white/35">
                        {sharePercent(source.views, data.totals.views)}%
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Perangkat" description="Jenis perangkat pengunjung">
              {data.devices.length === 0 ? (
                <p className="text-xs text-white/35">Belum ada data perangkat.</p>
              ) : (
                <>
                  <div className="flex h-2 overflow-hidden rounded-full bg-white/[.06]">
                    {data.devices.map((device) => (
                      <div
                        key={device.name}
                        className={DEVICE_STYLES[device.name]?.bar ?? 'bg-white/25'}
                        style={{ width: `${(device.views / (deviceTotal || 1)) * 100}%` }}
                        title={`${device.name}: ${formatNumber(device.views)}`}
                      />
                    ))}
                  </div>
                  <ul className="mt-4 space-y-2 text-xs">
                    {data.devices.map((device) => (
                      <li key={device.name} className="flex items-center gap-2">
                        <i
                          className={`size-2 shrink-0 rounded-full ${
                            DEVICE_STYLES[device.name]?.dot ?? 'bg-white/25'
                          }`}
                        />
                        <span className="flex-1 text-white/65">{device.name}</span>
                        <span className="font-bold tabular-nums text-white">{formatNumber(device.views)}</span>
                        <span className="w-9 text-right tabular-nums text-white/35">
                          {sharePercent(device.views, deviceTotal)}%
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Panel>

            <Panel title="Browser" description="Browser yang paling sering dipakai">
              {data.browsers.length === 0 ? (
                <p className="text-xs text-white/35">Belum ada data browser.</p>
              ) : (
                <ul className="space-y-2.5">
                  {data.browsers.map((browser) => (
                    <li key={browser.name} className="flex items-center gap-2 text-xs">
                      <span className="min-w-0 flex-1 truncate text-white/70">{browser.name}</span>
                      <span className="font-bold tabular-nums text-white">{formatNumber(browser.views)}</span>
                      <span className="w-9 text-right tabular-nums text-white/35">
                        {sharePercent(browser.views, data.totals.views)}%
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}
    </div>
  )
}

function Panel({
  title,
  description,
  className,
  children,
}: {
  title: string
  description?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <section className={`rounded-xl border border-white/8 bg-[#0d151d] p-5 ${className ?? ''}`}>
      <div className="mb-4">
        <h3 className="text-sm font-bold text-white">{title}</h3>
        {description && <p className="mt-0.5 text-[11px] text-white/40">{description}</p>}
      </div>
      {children}
    </section>
  )
}

function Kpi({
  label,
  value,
  icon,
  delta,
  hint,
}: {
  label: string
  value: number
  icon: React.ReactNode
  delta?: { current: number; previous: number }
  hint?: string
}) {
  return (
    <div className="rounded-xl border border-white/8 bg-[#0d151d] p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-wider text-white/40">{label}</span>
        <span className="text-[#b6e640]">{icon}</span>
      </div>
      <p className="text-2xl font-black tabular-nums tracking-tight text-white md:text-3xl">{formatNumber(value)}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
        {delta && <DeltaBadge current={delta.current} previous={delta.previous} />}
        {hint && <span className="text-white/40">{hint}</span>}
      </div>
    </div>
  )
}

function DeltaBadge({ current, previous }: { current: number; previous: number }) {
  if (previous === 0) {
    if (current === 0) {
      return (
        <span className="rounded-md border border-white/10 bg-white/[.04] px-1.5 py-0.5 text-[10px] font-bold text-white/40">
          0%
        </span>
      )
    }
    return (
      <span className="rounded-md border border-[#b6e640]/25 bg-[#b6e640]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#b6e640]">
        Baru
      </span>
    )
  }

  const change = Math.round(((current - previous) / previous) * 100)
  if (change === 0) {
    return (
      <span className="rounded-md border border-white/10 bg-white/[.04] px-1.5 py-0.5 text-[10px] font-bold text-white/45">
        0%
      </span>
    )
  }

  const up = change > 0
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
        up ? 'border-[#b6e640]/25 bg-[#b6e640]/10 text-[#b6e640]' : 'border-red-400/25 bg-red-400/10 text-red-300'
      }`}
    >
      {up ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
      {Math.abs(change)}%
    </span>
  )
}

function EmptyState({ days }: { days: number }) {
  return (
    <div className="rounded-xl border border-dashed border-white/12 bg-[#0d151d] px-6 py-14 text-center">
      <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-full border border-[#b6e640]/25 bg-[#b6e640]/10 text-[#b6e640]">
        <Eye size={20} />
      </div>
      <h3 className="text-base font-bold text-white">Belum ada kunjungan dalam {days} hari terakhir</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-white/45">
        Data terisi otomatis begitu pengunjung membuka situs. Buka halaman situs di jendela lain, lalu kembali ke sini
        untuk melihat statistiknya.
      </p>
    </div>
  )
}

function DashboardSkeleton() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="h-[122px] rounded-xl border border-white/8 bg-[#0d151d]" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="h-[340px] rounded-xl border border-white/8 bg-[#0d151d] lg:col-span-2" />
        <div className="h-[340px] rounded-xl border border-white/8 bg-[#0d151d]" />
      </div>
    </div>
  )
}
