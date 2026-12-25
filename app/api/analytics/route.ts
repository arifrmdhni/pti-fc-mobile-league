import { NextResponse } from 'next/server'
import { getAdminSession } from '@/lib/auth'
import { ANALYTICS_RANGES, getAnalyticsOverview } from '@/lib/analytics'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(request: Request) {
  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const url = new URL(request.url)
  const requested = Number(url.searchParams.get('range') ?? ANALYTICS_RANGES[0])
  const range = (ANALYTICS_RANGES as readonly number[]).includes(requested) ? requested : ANALYTICS_RANGES[0]

  try {
    const overview = await getAnalyticsOverview(range)
    return NextResponse.json(overview, { headers: NO_STORE })
  } catch (error) {
    console.error('[analytics] Failed to load overview', error)
    return NextResponse.json({ error: 'Unable to load analytics' }, { status: 500, headers: NO_STORE })
  }
}
