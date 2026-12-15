import { describe, expect, it } from 'vitest'
import { configuredBaseUrl } from '@/lib/base-url'

describe('configuredBaseUrl', () => {
    it('accepts a clean origin and strips trailing slashes', () => {
        expect(configuredBaseUrl('https://ethlink-app.vercel.app')).toBe('https://ethlink-app.vercel.app')
        expect(configuredBaseUrl('https://ethlink-app.vercel.app/')).toBe('https://ethlink-app.vercel.app')
    })

    it('repairs common dashboard mistakes', () => {
        expect(configuredBaseUrl('ethlink-app.vercel.app')).toBe('https://ethlink-app.vercel.app')
        expect(configuredBaseUrl('  "https://ethlink-app.vercel.app"  ')).toBe('https://ethlink-app.vercel.app')
        expect(configuredBaseUrl("'ethlink-app.vercel.app/'")).toBe('https://ethlink-app.vercel.app')
        expect(configuredBaseUrl('http://localhost:3000')).toBe('http://localhost:3000')
    })

    it('ignores empty or unusable values instead of throwing', () => {
        expect(configuredBaseUrl(undefined)).toBeUndefined()
        expect(configuredBaseUrl('   ')).toBeUndefined()
        expect(configuredBaseUrl('https:// ethlink-app.vercel.app')).toBeUndefined()
        expect(configuredBaseUrl('javascript://alert(1)')).toBeUndefined()
        expect(configuredBaseUrl('https://')).toBeUndefined()
    })
})
