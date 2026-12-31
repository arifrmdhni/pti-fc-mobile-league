import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { analyticsEvents } from '@/lib/db/schema'
import {
  ANALYTICS_EVENT_TYPES,
  describeClient,
  ensureAnalyticsSchema,
  hashVisitor,
  isBot,
  normalizeSource,
  type AnalyticsEventType,
} from '@/lib/analytics'

export const dynamic = 'force-dynamic'

const RATE_LIMIT_MAX = 60
const RATE_LIMIT_WINDOW_MS = 60_000
const PATH_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} &/.,+_-]{0,79}$/u
const SESSION_PATTERN = /^[A-Za-z0-9_-]{16,64}$/

const globalForRateLimit = globalThis as unknown as {
  analyticsRateLimit?: Map<string, { count: number; resetAt: number }>
}
const rateLimits = (globalForRateLimit.analyticsRateLimit ??= new Map())

function isRateLimited(ip: string) {
  const now = Date.now()
  if (rateLimits.size > 5000) rateLimits.clear()
  const entry = rateLimits.get(ip)
  if (!entry || entry.resetAt <= now) {
    rateLimits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS })
    return false
  }
  entry.count += 1
  return entry.count > RATE_LIMIT_MAX
}

export async function POST(request: Request) {
  let payload: Record<string, unknown>
  try {
    const parsed = await request.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid payload')
    payload = parsed as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }

  const type =
    typeof payload.type === 'string' && (ANALYTICS_EVENT_TYPES as readonly string[]).includes(payload.type)
      ? (payload.type as AnalyticsEventType)
      : null
  const rawPath = typeof payload.path === 'string' ? payload.path.trim() : ''
  const path = rawPath === '/' || PATH_PATTERN.test(rawPath) ? rawPath : null
  if (!type || !path) return NextResponse.json({ error: 'Invalid event' }, { status: 400 })

  const userAgent = request.headers.get('user-agent') ?? ''
  if (isBot(userAgent)) return new NextResponse(null, { status: 204 })

  const forwardedFor = request.headers.get('x-forwarded-for')
  const ip = forwardedFor?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown'
  if (isRateLimited(ip)) return new NextResponse(null, { status: 204 })

  const host =
    (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '').split(',')[0].trim() || null
  const referrerHeader =
    request.headers.get('referer') ?? (typeof payload.referrer === 'string' ? payload.referrer : null)
  const countryHeader = request.headers.get('x-vercel-ip-country')
  const country = countryHeader && /^[A-Z]{2}$/.test(countryHeader) ? countryHeader : null
  const { device, browser } = describeClient(userAgent)
  const visitorHash = hashVisitor(ip, userAgent)
  const sessionId =
    typeof payload.sessionId === 'string' && SESSION_PATTERN.test(payload.sessionId)
      ? payload.sessionId
      : `s_${visitorHash.slice(0, 20)}`

  try {
    await ensureAnalyticsSchema()
    await db.insert(analyticsEvents).values({
      type,
      path,
      referrer: normalizeSource(referrerHeader, host),
      device,
      browser,
      country,
      visitorHash,
      sessionId,
    })
    return new NextResponse(null, { status: 204 })
  } catch (error) {
    console.error('[analytics] Failed to store event', error)
    return NextResponse.json({ error: 'Unable to store event' }, { status: 500 })
  }
}
