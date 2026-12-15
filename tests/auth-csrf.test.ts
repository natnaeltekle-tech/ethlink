import { afterEach, describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { safeNextPath } from '@/lib/auth/profile-sync-path'
import { verifyRequestOrigin } from '@/lib/csrf'

describe('safeNextPath (open-redirect guard)', () => {
    it('keeps same-site paths', () => {
        expect(safeNextPath('/bookings?tab=active')).toBe('/bookings?tab=active')
        expect(safeNextPath(null)).toBe('/')
    })
    it('rejects other sites and browser-normalised tricks', () => {
        for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', '/\n/evil.example', 'evil.example', 'javascript:alert(1)']) {
            expect(safeNextPath(bad)).toBe('/')
        }
    })
})

describe('verifyRequestOrigin (exact matches only)', () => {
    const saved = process.env.NEXT_PUBLIC_BASE_URL
    afterEach(() => { if (saved === undefined) delete process.env.NEXT_PUBLIC_BASE_URL; else process.env.NEXT_PUBLIC_BASE_URL = saved })
    const req = (h: Record<string, string>, url = 'https://ethlink-app.vercel.app/api/x') => new NextRequest(url, { method: 'POST', headers: h })

    it('defaults to the production origin when NEXT_PUBLIC_BASE_URL is unset', () => {
        delete process.env.NEXT_PUBLIC_BASE_URL
        expect(verifyRequestOrigin(req({ origin: 'https://ethlink-app.vercel.app', host: 'ethlink-app.vercel.app' }))).toBe(true)
        expect(verifyRequestOrigin(req({ origin: 'https://ethlink-app.vercel.app', host: 'other.internal' }))).toBe(true)
    })
    it('allows the exact request host (previews, localhost)', () => {
        delete process.env.NEXT_PUBLIC_BASE_URL
        expect(verifyRequestOrigin(req({ origin: 'https://ethlink-git-x.vercel.app', host: 'ethlink-git-x.vercel.app' }))).toBe(true)
        expect(verifyRequestOrigin(req({ referer: 'http://localhost:3000/book', host: 'localhost:3000' }))).toBe(true)
    })
    it('rejects look-alike origins that the old substring check let through', () => {
        delete process.env.NEXT_PUBLIC_BASE_URL
        const host = 'ethlink-app.vercel.app'
        for (const origin of ['https://ethlink-app.vercel.app.evil.com', 'https://evil.com/ethlink-app.vercel.app', 'https://xethlink-app.vercel.app', 'null']) {
            expect(verifyRequestOrigin(req({ origin, host }))).toBe(false)
        }
        expect(verifyRequestOrigin(req({ referer: 'https://evil.com/?ethlink-app.vercel.app', host }))).toBe(false)
        expect(verifyRequestOrigin(req({ host }))).toBe(false)
    })
    it('honours NEXT_PUBLIC_BASE_URL when set', () => {
        process.env.NEXT_PUBLIC_BASE_URL = 'https://eth-links.et'
        expect(verifyRequestOrigin(req({ origin: 'https://eth-links.et', host: 'ethlink-app.vercel.app' }))).toBe(true)
    })
})
