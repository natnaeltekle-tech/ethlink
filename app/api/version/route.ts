import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/** Which build the server is running, so long-open app pages know to reload after a deploy. */
export function GET() {
    return NextResponse.json(
        { id: process.env.NEXT_PUBLIC_BUILD_ID || 'dev' },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    )
}
