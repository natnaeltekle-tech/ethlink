import type { MetadataRoute } from 'next'
import { getSiteUrl } from '@/lib/base-url'

/** Public catalogue is crawlable; accounts, workspaces, payments and APIs are not. */
export default function robots(): MetadataRoute.Robots {
    const site = getSiteUrl()
    return {
        rules: [{
            userAgent: '*',
            allow: ['/', '/services', '/services/'],
            disallow: [
                '/api/', '/admin', '/account', '/auth/', '/book/', '/bookings', '/checkout/', '/dashboard',
                '/messages', '/payment/', '/profile', '/provider/', '/r/', '/receipt/', '/saved', '/services/new', '/services/*/edit',
            ],
        }],
        sitemap: `${site}/sitemap.xml`,
        host: site,
    }
}
