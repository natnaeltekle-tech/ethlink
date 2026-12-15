import { headers } from 'next/headers'

/** Public production origin (no custom domain yet). */
export const PRODUCTION_SITE_URL = 'https://ethlink-app.vercel.app'

/**
 * NEXT_PUBLIC_BASE_URL as a clean origin, or undefined when unset or unusable.
 * Tolerates surrounding quotes/whitespace, a trailing slash and a missing scheme
 * ("ethlink-app.vercel.app" → "https://ethlink-app.vercel.app"); anything that still
 * isn't an http(s) URL is ignored rather than crashing the build or emitting bad links.
 */
export function configuredBaseUrl(raw = process.env.NEXT_PUBLIC_BASE_URL): string | undefined {
    const value = raw?.trim().replace(/^['"]+|['"]+$/g, '').trim()
    if (!value) return undefined
    const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`
    try {
        const url = new URL(withScheme)
        if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
        return url.origin
    } catch {
        return undefined
    }
}

/** Default share image (app/opengraph-image.jpg). Pages that set their own `openGraph`
 *  replace the root one entirely, so they must list an image explicitly. */
export const DEFAULT_SHARE_IMAGE = {
    url: '/opengraph-image.jpg',
    width: 1200,
    height: 630,
    alt: 'Eth-Links — find and book trusted local services in Ethiopia',
}

/**
 * Canonical public URL for SEO and share previews (metadataBase, canonical links,
 * robots, sitemap). Never a per-deployment *.vercel.app URL: those sit behind
 * Vercel Authentication, so crawlers and link previews can't load them.
 */
export function getSiteUrl(): string {
    return configuredBaseUrl() ?? PRODUCTION_SITE_URL
}

/**
 * Absolute base URL of this deployment for links that leave the request
 * (emails, payment-provider return/callback URLs).
 *
 * Order: NEXT_PUBLIC_BASE_URL → Vercel production domain → this deployment's
 * Vercel URL → localhost (dev). Never hard-codes a domain, so the web app,
 * the Capacitor app and every *.vercel.app alias keep working.
 */
export function getBaseUrl(): string {
    const explicit = configuredBaseUrl()
    if (explicit) return explicit

    const production = process.env.VERCEL_PROJECT_PRODUCTION_URL
    if (process.env.VERCEL_ENV === 'production' && production) return `https://${production}`

    if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`

    return 'http://localhost:3000'
}

/**
 * Base URL of the host the current request came in on (server actions /
 * route handlers), so users are returned to the same domain they used.
 * Falls back to getBaseUrl() outside a request.
 */
export async function getRequestBaseUrl(): Promise<string> {
    const explicit = configuredBaseUrl()
    if (explicit) return explicit

    try {
        const h = await headers()
        const host = h.get('x-forwarded-host') || h.get('host')
        if (host) {
            const proto = h.get('x-forwarded-proto') || (host.startsWith('localhost') ? 'http' : 'https')
            return `${proto}://${host}`
        }
    } catch {
        /* not in a request scope */
    }
    return getBaseUrl()
}
