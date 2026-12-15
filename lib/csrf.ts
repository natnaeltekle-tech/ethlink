import { NextRequest } from 'next/server'

/** Production origin. NEXT_PUBLIC_BASE_URL overrides it (e.g. a custom domain later). */
export const DEFAULT_APP_ORIGIN = 'https://ethlink-app.vercel.app'

function originOf(value: string | null | undefined): URL | null {
    if (!value) return null
    try {
        const u = new URL(value)
        return u.protocol === 'https:' || u.protocol === 'http:' ? u : null
    } catch {
        return null
    }
}

/** The configured app origin (exact scheme + host + port). */
export function appOrigin(): string {
    return originOf(process.env.NEXT_PUBLIC_BASE_URL?.trim())?.origin ?? DEFAULT_APP_ORIGIN
}

/**
 * Verify request origin for mutating API routes (exact matches only, never substrings).
 * Allowed: the configured app origin, or the exact host this request was sent to
 * (covers Vercel preview URLs and localhost). Webhook endpoints that use HMAC
 * signatures are exempt (see isSignedWebhookRoute).
 */
export function verifyRequestOrigin(request: NextRequest): boolean {
    const source = originOf(request.headers.get('origin')) ?? originOf(request.headers.get('referer'))
    if (!source) return false // no usable Origin/Referer — reject (likely a cross-site or direct call)

    if (source.origin === appOrigin()) return true
    const host = request.headers.get('host')?.trim().toLowerCase()
    return Boolean(host) && source.host.toLowerCase() === host
}

/**
 * Returns true if the route is a signed webhook (HMAC- or shared-secret-verified, no CSRF needed).
 */
export function isSignedWebhookRoute(pathname: string): boolean {
    return pathname.startsWith('/api/payment/callback')
        // Chapa payment/payout webhooks + transfer approval (HMAC-verified in the route)
        || pathname.startsWith('/api/webhooks/chapa')
        // Vercel Cron, verified by Authorization: Bearer CRON_SECRET
        || pathname.startsWith('/api/cron/')
        // Supabase Database Webhook, verified by the x-push-webhook-secret header
        || pathname === '/api/push/dispatch'
}
