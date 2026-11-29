import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
const FAKE = (n: number) => `AIza${'x'.repeat(30)}${n}`
const VARS = ['GOOGLE_API_KEY', 'GOOGLE_API_KEY_2', 'GOOGLE_API_KEY_3', 'GEMINI_API_KEY', 'GEMINI_API_KEY_2', 'GEMINI_MODEL_VERSION', 'GEMINI_FALLBACK_MODEL']
async function load(env: Record<string, string>) {
    vi.resetModules()
    for (const v of VARS) vi.stubEnv(v, env[v] ?? '')
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    return import('@/lib/gemini')
}
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('Gemini keys and models from env', () => {
    it('defaults to free-tier Flash-Lite models', async () => {
        const g = await load({ GOOGLE_API_KEY: FAKE(1) })
        expect([g.GEMINI_MODEL_VERSION, g.GEMINI_FALLBACK_MODEL]).toEqual(['gemini-flash-lite-latest', 'gemini-3.1-flash-lite'])
        expect(g.aiKeyCount()).toBe(1)
    })
    it('two keys → both used for rotation', async () => {
        const g = await load({ GOOGLE_API_KEY: FAKE(1), GOOGLE_API_KEY_2: FAKE(2) })
        expect(g.aiKeyCount()).toBe(2)
    })
    it('keys pasted into the model variables are used as keys, never as model names', async () => {
        const g = await load({ GEMINI_MODEL_VERSION: FAKE(1), GEMINI_FALLBACK_MODEL: FAKE(2) })
        expect(g.isAIConfigured()).toBe(true)
        expect(g.aiKeyCount()).toBe(2)
        expect(g.GEMINI_MODEL_VERSION).toBe('gemini-flash-lite-latest')
        expect(g.GEMINI_FALLBACK_MODEL).toBe('gemini-3.1-flash-lite')
        expect(console.warn).toHaveBeenCalledWith(expect.not.stringContaining('AIza'))
    })
    it('real model names in the model variables are respected; retired ones ignored', async () => {
        let g = await load({ GOOGLE_API_KEY: FAKE(1), GEMINI_MODEL_VERSION: 'gemini-flash-lite-latest', GEMINI_FALLBACK_MODEL: 'gemini-2.5-flash-lite' })
        expect(g.GEMINI_FALLBACK_MODEL).toBe('gemini-2.5-flash-lite')
        g = await load({ GOOGLE_API_KEY: FAKE(1), GEMINI_MODEL_VERSION: 'gemini-pro' })
        expect(g.GEMINI_MODEL_VERSION).toBe('gemini-flash-lite-latest')
    })
    it('no key at all → AI off (built-in search only)', async () => {
        const g = await load({})
        expect(g.isAIConfigured()).toBe(false)
    })
    it('duplicate keys count once', async () => {
        const g = await load({ GOOGLE_API_KEY: FAKE(1), GEMINI_API_KEY: FAKE(1) })
        expect(g.aiKeyCount()).toBe(1)
    })
    it('a new-format "AQ." key in GEMINI_MODEL_VERSION is used as a key, never as a model name', async () => {
        const aq = `AQ.Ab8${'y'.repeat(40)}`
        const g = await load({ GOOGLE_API_KEY: FAKE(1), GEMINI_MODEL_VERSION: aq })
        expect(g.GEMINI_MODEL_VERSION).toBe('gemini-flash-lite-latest')
        expect(g.aiKeyCount()).toBe(2)
        expect(console.warn).toHaveBeenCalledWith(expect.not.stringContaining('AQ.Ab8'))
    })
    it('anything that is not a Gemini model name falls back to the default', async () => {
        for (const bad of ['hello', 'flash lite', 'gpt-4o', 'https://example.com', 'gemini flash']) {
            const g = await load({ GOOGLE_API_KEY: FAKE(1), GEMINI_MODEL_VERSION: bad })
            expect(g.GEMINI_MODEL_VERSION).toBe('gemini-flash-lite-latest')
        }
        const g = await load({ GOOGLE_API_KEY: FAKE(1), GEMINI_MODEL_VERSION: 'models/Gemini-2.5-Flash-Lite' })
        expect(g.GEMINI_MODEL_VERSION).toBe('gemini-2.5-flash-lite')
    })
    it('keys are redacted from anything logged', async () => {
        const g = await load({ GOOGLE_API_KEY: FAKE(1) })
        const msg = `fetch https://x/models/AQ.Ab8${'z'.repeat(30)}:generateContent?key=${FAKE(9)} failed`
        const out = g.redactKeys(msg)
        expect(out).not.toMatch(/AQ\.Ab8|AIza/)
        expect(out).toContain('[redacted-key]')
    })
})
