import type { MetadataRoute } from 'next'
import { createClient } from '@supabase/supabase-js'
import { getSiteUrl } from '@/lib/base-url'

// Rebuilt at most hourly; new services appear without a deploy.
export const revalidate = 3600

const STATIC_PAGES = ['', '/services', '/about', '/contact', '/privacy', '/terms'] as const

/** Public pages plus every service a guest can open (active, verified provider — enforced by RLS). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const site = getSiteUrl()
    const now = new Date()
    const entries: MetadataRoute.Sitemap = STATIC_PAGES.map((path) => ({
        url: `${site}${path}`,
        lastModified: now,
        changeFrequency: path === '' || path === '/services' ? 'daily' : 'monthly',
        priority: path === '' ? 1 : path === '/services' ? 0.9 : 0.3,
    }))

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!url || !key) return entries

    try {
        // Anonymous client: the sitemap must list exactly what a guest may see.
        const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
        const { data, error } = await supabase
            .from('services')
            .select('id, updated_at, created_at')
            .eq('is_active', true)
            .order('updated_at', { ascending: false })
            .limit(5000)
        if (error) throw error
        for (const s of data ?? []) {
            entries.push({
                url: `${site}/services/${s.id}`,
                lastModified: new Date(s.updated_at ?? s.created_at ?? now),
                changeFrequency: 'weekly',
                priority: 0.7,
            })
        }
    } catch (e) {
        console.warn('[sitemap] services unavailable:', e instanceof Error ? e.message : e)
    }
    return entries
}
