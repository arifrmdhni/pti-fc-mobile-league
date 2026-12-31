import { createHmac } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'

export const ANALYTICS_TIMEZONE = 'Asia/Jakarta'
export const ANALYTICS_EVENT_TYPES = ['page_view', 'tab_view'] as const
export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number]
export const ANALYTICS_RANGES = [7, 14, 30, 90] as const

const DAY_MS = 24 * 60 * 60 * 1000
const JAKARTA_OFFSET = '+07:00'

const globalForAnalytics = globalThis as unknown as { analyticsSchema?: Promise<void> }

// The table is created lazily so the feature works on a fresh database without a migration step.
export function ensureAnalyticsSchema(): Promise<void> {
  if (!globalForAnalytics.analyticsSchema) {
    globalForAnalytics.analyticsSchema = (async () => {
      await db.execute(sql`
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
      await db.execute(sql`create index if not exists analytics_events_created_at_idx on analytics_events (created_at)`)
      await db.execute(sql`create index if not exists analytics_events_type_created_at_idx on analytics_events (type, created_at)`)
    })().catch((error) => {
      globalForAnalytics.analyticsSchema = undefined
      throw error
    })
  }
  return globalForAnalytics.analyticsSchema
}

const BOT_PATTERN =
  /bot|crawler|spider|crawl|slurp|bingpreview|facebookexternalhit|curl\/|wget\/|python-requests|go-http-client/i

export function isBot(userAgent: string): boolean {
  return !userAgent || BOT_PATTERN.test(userAgent)
}

export function describeClient(userAgent: string): { device: string; browser: string } {
  const ua = userAgent.toLowerCase()
  const isTablet = /ipad|tablet|playbook|silk|android(?!.*mobile)/.test(ua)
  const isMobile = !isTablet && /mobi|iphone|ipod|android|blackberry|opera mini|iemobile/.test(ua)
  const device = isTablet ? 'Tablet' : isMobile ? 'Mobile' : 'Desktop'

  let browser = 'Other'
  if (/edg\//.test(ua)) browser = 'Edge'
  else if (/opr\/|opera/.test(ua)) browser = 'Opera'
  else if (/samsungbrowser/.test(ua)) browser = 'Samsung Internet'
  else if (/firefox\/|fxios/.test(ua)) browser = 'Firefox'
  else if (/chrome\/|crios|chromium/.test(ua)) browser = 'Chrome'
  else if (/safari\//.test(ua)) browser = 'Safari'

  return { device, browser }
}

const SOURCE_ALIASES: Array<[RegExp, string]> = [
  [/(^|\.)google\.[a-z.]+$/, 'Google'],
  [/(^|\.)(bing|live|msn)\.com$/, 'Bing'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, 'Facebook'],
  [/(^|\.)(t\.co|x\.com|twitter\.com)$/, 'X (Twitter)'],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, 'WhatsApp'],
  [/(^|\.)(telegram\.org|t\.me)$/, 'Telegram'],
  [/(^|\.)(tiktok\.com|douyin\.com)$/, 'TikTok'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'],
  [/(^|\.)linkedin\.com$/, 'LinkedIn'],
  // The v0 preview embeds the app in an iframe, which is not real referral traffic.
  [/(^|\.)(v0\.app|v0\.dev|v0\.build)$/, 'Langsung'],
]

function hostnameOf(raw: string): string | null {
  try {
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`)
    return url.hostname.toLowerCase().replace(/^www\./, '') || null
  } catch {
    return null
  }
}

export function normalizeSource(raw: string | null | undefined, ownHost: string | null): string {
  if (!raw) return 'Langsung'
  const host = hostnameOf(raw)
  if (!host) return 'Langsung'
  const own = ownHost ? hostnameOf(ownHost) : null
  if (own && host === own) return 'Langsung'
  const alias = SOURCE_ALIASES.find(([pattern]) => pattern.test(host))
  return alias ? alias[1] : host
}

// Daily rotating, secret-keyed visitor id. No raw IP ever reaches the database.
export function hashVisitor(ip: string, userAgent: string, now = new Date()): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: ANALYTICS_TIMEZONE }).format(now)
  const secret = process.env.ADMIN_SESSION_SECRET ?? 'pti-analytics'
  return createHmac('sha256', `pti-analytics:${secret}`)
    .update(`${ip}|${userAgent}|${day}`)
    .digest('hex')
    .slice(0, 32)
}

function startOfJakartaDay(now = new Date()): Date {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: ANALYTICS_TIMEZONE }).format(now)
  return new Date(`${day}T00:00:00${JAKARTA_OFFSET}`)
}

function rowsOf<T>(result: unknown): T[] {
  return ((result as { rows?: T[] }).rows ?? []) as T[]
}

type SummaryRow = { views: number; visitors: number; sessions: number; tab_views: number }
type DailyRow = { day: string; views: number; visitors: number }
type NameRow = { name: string; views: number }
type RecentRow = {
  type: string
  path: string
  device: string
  browser: string
  country: string | null
  referrer: string | null
  at: Date | string
}

export type AnalyticsOverview = {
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

export async function getAnalyticsOverview(rangeDays: number): Promise<AnalyticsOverview> {
  await ensureAnalyticsSchema()

  const todayStart = startOfJakartaDay()
  const start = new Date(todayStart.getTime() - (rangeDays - 1) * DAY_MS)
  const previousStart = new Date(start.getTime() - rangeDays * DAY_MS)

  const [summaryResult, previousResult, todayResult, dailyResult, tabsResult, sourcesResult, devicesResult, browsersResult, recentResult] =
    await Promise.all([
      db.execute(sql`
        select
          count(*) filter (where type = 'page_view')::int as views,
          count(distinct visitor_hash) filter (where type = 'page_view')::int as visitors,
          count(distinct session_id) filter (where type = 'page_view')::int as sessions,
          count(*) filter (where type = 'tab_view')::int as tab_views
        from analytics_events
        where created_at >= ${start}
      `),
      db.execute(sql`
        select
          count(*) filter (where type = 'page_view')::int as views,
          count(distinct visitor_hash) filter (where type = 'page_view')::int as visitors,
          count(distinct session_id) filter (where type = 'page_view')::int as sessions
        from analytics_events
        where created_at >= ${previousStart} and created_at < ${start}
      `),
      db.execute(sql`
        select
          count(*) filter (where type = 'page_view')::int as views,
          count(distinct visitor_hash) filter (where type = 'page_view')::int as visitors
        from analytics_events
        where created_at >= ${todayStart}
      `),
      db.execute(sql`
        select
          to_char(created_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD') as day,
          count(*) filter (where type = 'page_view')::int as views,
          count(distinct visitor_hash) filter (where type = 'page_view')::int as visitors
        from analytics_events
        where created_at >= ${start}
        group by day
        order by day asc
      `),
      db.execute(sql`
        select path as name, count(*)::int as views
        from analytics_events
        where type = 'tab_view' and created_at >= ${start}
        group by path
        order by views desc, name asc
        limit 8
      `),
      db.execute(sql`
        select coalesce(referrer, 'Langsung') as name, count(*)::int as views
        from analytics_events
        where type = 'page_view' and created_at >= ${start}
        group by 1
        order by views desc, name asc
        limit 6
      `),
      db.execute(sql`
        select device as name, count(*)::int as views
        from analytics_events
        where type = 'page_view' and created_at >= ${start}
        group by device
        order by views desc
      `),
      db.execute(sql`
        select browser as name, count(*)::int as views
        from analytics_events
        where type = 'page_view' and created_at >= ${start}
        group by browser
        order by views desc
        limit 6
      `),
      db.execute(sql`
        select type, path, device, browser, country, referrer, created_at as at
        from analytics_events
        where type = 'page_view'
        order by created_at desc
        limit 8
      `),
    ])

  const summary = rowsOf<SummaryRow>(summaryResult)[0] ?? { views: 0, visitors: 0, sessions: 0, tab_views: 0 }
  const previous = rowsOf<Omit<SummaryRow, 'tab_views'>>(previousResult)[0] ?? { views: 0, visitors: 0, sessions: 0 }
  const today = rowsOf<{ views: number; visitors: number }>(todayResult)[0] ?? { views: 0, visitors: 0 }
  const dailyRows = rowsOf<DailyRow>(dailyResult)
  const dailyMap = new Map(dailyRows.map((row) => [row.day, row]))

  const daily = Array.from({ length: rangeDays }, (_, index) => {
    const date = new Date(start.getTime() + index * DAY_MS)
    const key = new Intl.DateTimeFormat('en-CA', { timeZone: ANALYTICS_TIMEZONE }).format(date)
    const row = dailyMap.get(key)
    return { date: key, views: row?.views ?? 0, visitors: row?.visitors ?? 0 }
  })

  const toNameRows = (result: unknown) => rowsOf<NameRow>(result).map((row) => ({ name: row.name, views: row.views }))

  return {
    range: rangeDays,
    generatedAt: new Date().toISOString(),
    totals: {
      views: summary.views,
      visitors: summary.visitors,
      sessions: summary.sessions,
      tabViews: summary.tab_views,
      avgTabsPerVisit: summary.views ? Math.round((summary.tab_views / summary.views) * 10) / 10 : 0,
    },
    previous: { views: previous.views, visitors: previous.visitors, sessions: previous.sessions },
    today: { views: today.views, visitors: today.visitors },
    daily,
    tabs: toNameRows(tabsResult),
    sources: toNameRows(sourcesResult),
    devices: toNameRows(devicesResult),
    browsers: toNameRows(browsersResult),
    recent: rowsOf<RecentRow>(recentResult).map((row) => ({
      type: row.type,
      path: row.path,
      device: row.device,
      browser: row.browser,
      country: row.country,
      referrer: row.referrer ?? 'Langsung',
      at: new Date(row.at).toISOString(),
    })),
  }
}
