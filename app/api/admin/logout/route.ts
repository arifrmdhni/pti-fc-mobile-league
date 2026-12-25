import { NextResponse } from 'next/server'
import { ADMIN_COOKIE, adminCookieOptions } from '@/lib/auth'

export async function POST() {
  const response = NextResponse.json({ ok: true })
  response.cookies.set({ name: ADMIN_COOKIE, value: '', ...adminCookieOptions(0) })
  return response
}
