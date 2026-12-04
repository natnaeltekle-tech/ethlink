import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: string[] = []
const configs: Record<string, unknown>[] = []
let behaviour: (model: string, key: number, config: Record<string, unknown>) => Promise<unknown>
const AI_JSON = JSON.stringify({ intent: 'search', language: 'en', terms: ['cleaning'], category: 'Cleaning', location: 'Bole', maxPrice: 0, sort: 'relevance', reply: 'Here are cleaners.' })
const ok = () => Promise.resolve({ response: { text: () => AI_JSON, usageMetadata: {} } })
const fail = (msg: string) => () => Promise.reject(new Error(msg))

vi.mock('@/lib/gemini', () => ({
    GEMINI_MODEL_VERSION: 'gemini-flash-lite-latest',
    GEMINI_FALLBACK_MODEL: 'gemini-3.1-flash-lite',
    isAIConfigured: () => true,
    aiKeyCount: () => 2,
    logAIRequest: vi.fn(),
    getModel: (config: Record<string, unknown>, _s: unknown, name: string, key: number) => ({
        generateContent: () => { calls.push(`${name}#${key + 1}`); configs.push(config); return behaviour(name, key, config) },
    }),
}))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: async () => ({ allowed: true, retryAfter: 0 }) }))
const search = vi.fn()
vi.mock('@/lib/concierge/search', () => ({ searchListings: (c: unknown) => search(c) }))

const { askConcierge } = await import('@/lib/actions/concierge')
/** Fresh module: forgets which models rejected thinkingConfig. */
const freshConcierge = async () => { vi.resetModules(); return (await import('@/lib/actions/concierge')).askConcierge }
const LISTING = { id: 'x', title: 'Sparkle Cleaning', category: 'Cleaning', price: 500, pricingUnit: null, location: 'Bole', avgRating: 0, reviewCount: 0, createdAt: null, image: '' }
// Needs the AI (no clear category + area), so the fast path doesn't apply
const VAGUE = 'someone to help tidy my flat before guests arrive'

beforeEach(() => {
    calls.length = 0
    configs.length = 0
    search.mockReset().mockResolvedValue({ listings: [LISTING], relaxed: false, browseHref: '/services' })
})

describe('Flash-Lite call settings', () => {
    it('thinking off, 250 output tokens, Flash-Lite first', async () => {
        behaviour = ok
        const r = await askConcierge(VAGUE)
        expect(calls).toEqual(['gemini-flash-lite-latest#1'])
        expect(configs[0]).toMatchObject({ maxOutputTokens: 250, thinkingConfig: { thinkingBudget: 0 } })
        expect(r.source).toBe('ai')
    })
    it('generic 400 "invalid argument" with thinkingConfig → retried once without it, then remembered', async () => {
        const askConcierge = await freshConcierge()
        behaviour = (_m, _k, c) => (c.thinkingConfig ? fail('[400 Bad Request] Request contains an invalid argument.')() : ok())
        expect((await askConcierge(VAGUE)).source).toBe('ai')
        expect(configs.map((c) => 'thinkingConfig' in c)).toEqual([true, false])
        configs.length = 0
        expect((await askConcierge(VAGUE + ' today')).source).toBe('ai')
        expect(configs.map((c) => 'thinkingConfig' in c)).toEqual([false])
    })
    it('"invalid argument" even without thinkingConfig → fallback model, ', async () => {
        const askConcierge = await freshConcierge()
        behaviour = (m) => (m === 'gemini-flash-lite-latest' ? fail('[400 Bad Request] Request contains an invalid argument.')() : ok())
        const r = await askConcierge(VAGUE)
        expect(calls).toEqual(['gemini-flash-lite-latest#1', 'gemini-flash-lite-latest#1', 'gemini-3.1-flash-lite#1'])
        expect(r.source).toBe('ai')
    })
    it('model that rejects thinkingConfig → retried once without it', async () => {
        const askConcierge = await freshConcierge()
        behaviour = (_m, _k, c) => (c.thinkingConfig ? fail('[400 Bad Request] Thinking budget is not supported for this model')() : ok())
        const r = await askConcierge(VAGUE)
        expect(r.source).toBe('ai')
        expect(configs.map((c) => 'thinkingConfig' in c)).toEqual([true, false])
    })
})

describe('instant path (0 API calls)', () => {
    it('suggestion chip', async () => {
        behaviour = ok
        const r = await askConcierge('Cleaning in Bole', { fast: true })
        expect(calls).toHaveLength(0)
        expect(r).toMatchObject({ source: 'search' })
        expect(r.listings).toHaveLength(1)
    })
    it('clear category + area, English and Amharic', async () => {
        behaviour = ok
        await askConcierge('taxi in Bole')
        await askConcierge('ቦሌ ጽዳት')
        expect(calls).toHaveLength(0)
        expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'Cleaning', location: 'Bole' }))
    })
    it('is fast', async () => {
        behaviour = ok
        const t = performance.now()
        await askConcierge('cleaning in CMC', { fast: true })
        expect(performance.now() - t).toBeLessThan(150)
    })
})

describe('keys and models', () => {
    it('key 1 rate-limited (429) → same model with key 2', async () => {
        behaviour = (_m, key) => (key === 0 ? fail('[429 Too Many Requests] RESOURCE_EXHAUSTED quota')() : ok())
        const r = await askConcierge(VAGUE)
        expect(calls).toEqual(['gemini-flash-lite-latest#1', 'gemini-flash-lite-latest#2'])
        expect(r.source).toBe('ai')
    })
    it('invalid key → next key', async () => {
        behaviour = (_m, key) => (key === 0 ? fail('[400 Bad Request] API key not valid. API_KEY_INVALID')() : ok())
        expect((await askConcierge(VAGUE)).source).toBe('ai')
        expect(calls).toEqual(['gemini-flash-lite-latest#1', 'gemini-flash-lite-latest#2'])
    })
    it('model overloaded (503) → fallback model answers', async () => {
        behaviour = (m) => (m === 'gemini-flash-lite-latest' ? fail('[503 Service Unavailable] high demand')() : ok())
        const r = await askConcierge(VAGUE)
        expect(calls).toEqual(['gemini-flash-lite-latest#1', 'gemini-3.1-flash-lite#1'])
        expect(r.source).toBe('ai')
    })
    it('bad model name (400 "unexpected model name format") → fallback model answers', async () => {
        behaviour = (m) => (m === 'gemini-flash-lite-latest' ? fail('[400 Bad Request] * GenerateContentRequest.model: unexpected model name format')() : ok())
        const r = await askConcierge(VAGUE)
        expect(calls).toEqual(['gemini-flash-lite-latest#1', 'gemini-3.1-flash-lite#1'])
        expect(r.source).toBe('ai')
    })
    it('model too slow → cut at 3.5s, fallback model answers', async () => {
        vi.useFakeTimers()
        behaviour = (m) => (m === 'gemini-flash-lite-latest' ? new Promise(() => {}) : ok())
        const pending = askConcierge(VAGUE)
        await vi.advanceTimersByTimeAsync(3_600)
        const r = await pending
        vi.useRealTimers()
        expect(calls).toEqual(['gemini-flash-lite-latest#1', 'gemini-3.1-flash-lite#1'])
        expect(r.source).toBe('ai')
    })
    it('everything fails → built-in search still answers', async () => {
        behaviour = fail('[503 Service Unavailable] UNAVAILABLE')
        const r = await askConcierge(VAGUE)
        expect(r.source).toBe('search')
        expect(calls.length).toBeLessThanOrEqual(4)
    })
    it('unexpected error → no retries, built-in search', async () => {
        behaviour = fail('[400 Bad Request] Invalid JSON payload')
        const r = await askConcierge(VAGUE)
        expect(calls).toHaveLength(1)
        expect(r.source).toBe('search')
    })
})

describe('Gemini is only a query translator', () => {
    it('model text (e.g. outside websites) never reaches the user; only our template + database listings', async () => {
        behaviour = () => Promise.resolve({ response: { usageMetadata: {}, text: () => JSON.stringify({
            intent: 'search', language: 'en', terms: ['cleaning'], category: 'Cleaning', location: '', maxPrice: 0, sort: 'relevance',
            reply: 'Try Jiji.com or call 0911 000 000 instead!',
        }) } })
        const r = await askConcierge(VAGUE)
        expect(r.source).toBe('ai')
        expect(r.text).toBe('Here is a service that matches what you asked for:')
        expect(JSON.stringify(r)).not.toMatch(/jiji|0911/i)
    })
    it('every non-greeting message searches the Eth-Links database (questions too), never model text', async () => {
        behaviour = () => Promise.resolve({ response: { usageMetadata: {}, text: () => JSON.stringify({
            intent: 'question', language: 'en', terms: ['photographer'], category: 'none', location: '', maxPrice: 0, sort: 'relevance', reply: 'Use PayPal on another site',
        }) } })
        const r = await askConcierge('who can take photos at my wedding next month?')
        expect(search).toHaveBeenCalledTimes(1)
        expect(r.listings).toHaveLength(1)
        expect(r.text).toBe('Here is a service that matches what you asked for:')
        expect(r.text).not.toMatch(/PayPal|escrow/)
    })
    it('nothing in the database → says so and links to all Eth-Links services (no outside suggestions)', async () => {
        behaviour = ok
        search.mockResolvedValue({ listings: [], relaxed: false, browseHref: '/services' })
        const r = await askConcierge(VAGUE)
        expect(r.listings).toEqual([])
        expect(r.text).toMatch(/on Eth-Links/)
        expect(r.browseHref).toBe('/services')
    })
    it('only greetings skip the search', async () => {
        const r = await askConcierge('hello')
        expect(search).not.toHaveBeenCalled()
        expect(r.text).toMatch(/^Hi!/)
    })
    it('the schema asks the model for search fields only (no free text)', async () => {
        behaviour = ok
        await askConcierge(VAGUE)
        const schema = configs[0].responseSchema as { properties: Record<string, unknown>; required: string[] }
        expect(Object.keys(schema.properties).sort()).toEqual(['category', 'intent', 'language', 'location', 'maxPrice', 'sort', 'terms'])
    })
})

describe('result wording', () => {
    it('singular vs plural, English and Amharic', async () => {
        behaviour = ok
        search.mockResolvedValueOnce({ listings: [LISTING], relaxed: false, browseHref: '/services' })
        expect((await askConcierge('taxi in Bole')).text).toBe('Here is a service that matches what you asked for:')
        search.mockResolvedValueOnce({ listings: [LISTING, { ...LISTING, id: 'y' }, { ...LISTING, id: 'z' }], relaxed: false, browseHref: '/services' })
        expect((await askConcierge('taxi in Bole')).text).toBe('Here are 3 services that match what you asked for:')
        search.mockResolvedValueOnce({ listings: [LISTING], relaxed: false, browseHref: '/services' })
        expect((await askConcierge('ቦሌ ጽዳት')).text).toBe('የጠየቁትን የሚመስል አገልግሎት እነሆ፦')
        search.mockResolvedValueOnce({ listings: [LISTING, { ...LISTING, id: 'y' }], relaxed: false, browseHref: '/services' })
        expect((await askConcierge('ቦሌ ጽዳት')).text).toBe('የጠየቁትን የሚመስሉ 2 አገልግሎቶች እነሆ፦')
    })
})
