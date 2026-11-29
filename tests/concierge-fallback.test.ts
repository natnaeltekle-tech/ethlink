import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: string[] = []
const behaviour: Record<string, () => Promise<unknown>> = {}
const AI_JSON = JSON.stringify({ intent: 'search', language: 'en', terms: ['cleaning'], category: 'Cleaning', location: 'Bole', maxPrice: 0, sort: 'relevance', reply: 'Here are cleaners in Bole.' })
const ok = () => Promise.resolve({ response: { text: () => AI_JSON, usageMetadata: {} } })

vi.mock('@/lib/gemini', () => ({
    GEMINI_MODEL_VERSION: 'gemini-flash-latest',
    GEMINI_FALLBACK_MODEL: 'gemini-flash-lite-latest',
    isAIConfigured: () => true,
    logAIRequest: vi.fn(),
    getModel: (_c: unknown, _s: unknown, name: string) => ({ generateContent: () => { calls.push(name); return behaviour[name]() } }),
}))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: async () => ({ allowed: true, retryAfter: 0 }) }))
const search = vi.fn()
vi.mock('@/lib/concierge/search', () => ({ searchListings: (c: unknown) => search(c) }))

const { askConcierge } = await import('@/lib/actions/concierge')
const LISTING = { id: 'x', title: 'Sparkle Cleaning', category: 'Cleaning', price: 500, pricingUnit: null, location: 'Bole', avgRating: 0, reviewCount: 0, createdAt: null, image: '' }

beforeEach(() => {
    calls.length = 0
    search.mockReset().mockResolvedValue({ listings: [LISTING], relaxed: false, browseHref: '/services' })
})

describe('Gemini fallback chain', () => {
    it('main model answers → no fallback call', async () => {
        behaviour['gemini-flash-latest'] = ok
        const r = await askConcierge('cleaning in Bole')
        expect(calls).toEqual(['gemini-flash-latest'])
        expect(r).toMatchObject({ source: 'ai', text: 'Here are cleaners in Bole.' })
    })
    it('main model overloaded (503) → Flash-Lite answers', async () => {
        behaviour['gemini-flash-latest'] = () => Promise.reject(new Error('[503 Service Unavailable] This model is currently experiencing high demand'))
        behaviour['gemini-flash-lite-latest'] = ok
        const r = await askConcierge('cleaning in Bole')
        expect(calls).toEqual(['gemini-flash-latest', 'gemini-flash-lite-latest'])
        expect(r.source).toBe('ai')
        expect(search).toHaveBeenCalledWith(expect.objectContaining({ category: 'Cleaning', location: 'Bole' }))
    })
    it('main model too slow → Flash-Lite answers', async () => {
        vi.useFakeTimers()
        behaviour['gemini-flash-latest'] = () => new Promise(() => {}) // never answers
        behaviour['gemini-flash-lite-latest'] = ok
        const pending = askConcierge('cleaning in Bole')
        await vi.advanceTimersByTimeAsync(7_100)
        const r = await pending
        vi.useRealTimers()
        expect(calls).toEqual(['gemini-flash-latest', 'gemini-flash-lite-latest'])
        expect(r.source).toBe('ai')
    })
    it('invalid key (400) → no pointless retry, built-in search answers', async () => {
        behaviour['gemini-flash-latest'] = () => Promise.reject(new Error('[400 Bad Request] API key not valid'))
        const r = await askConcierge('cleaning in Bole')
        expect(calls).toEqual(['gemini-flash-latest'])
        expect(r.source).toBe('search')
        expect(r.listings).toHaveLength(1)
    })
    it('both models fail → built-in search still answers (English + Amharic)', async () => {
        behaviour['gemini-flash-latest'] = () => Promise.reject(new Error('429 RESOURCE_EXHAUSTED'))
        behaviour['gemini-flash-lite-latest'] = () => Promise.reject(new Error('503 UNAVAILABLE'))
        const r = await askConcierge('ቦሌ ጽዳት')
        expect(calls).toHaveLength(2)
        expect(r).toMatchObject({ source: 'search', lang: 'am' })
        expect(search).toHaveBeenCalledWith(expect.objectContaining({ category: 'Cleaning', location: 'Bole' }))
    })
})
