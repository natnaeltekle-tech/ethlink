import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isStaleAppError, reloadForUpdate, takeChatResume } from '@/lib/app-update'

function fakeWindow() {
    const store = new Map<string, string>()
    const reload = vi.fn()
    vi.stubGlobal('window', {
        location: { reload },
        sessionStorage: {
            getItem: (k: string) => store.get(k) ?? null,
            setItem: (k: string, v: string) => void store.set(k, v),
            removeItem: (k: string) => void store.delete(k),
        },
    })
    return { reload, store }
}

describe('stale deploy detection', () => {
    it('recognises the Next.js "action not found" error', () => {
        expect(isStaleAppError(new Error('Server Action "60f3358f9b" was not found on the server. \nRead more: …'))).toBe(true)
        expect(isStaleAppError(new Error('Failed to find Server Action "abc". This request might be from an older or newer deployment.'))).toBe(true)
    })
    it('ignores ordinary failures', () => {
        expect(isStaleAppError(new Error('Failed to fetch'))).toBe(false)
        expect(isStaleAppError(new Error('Rate limited'))).toBe(false)
        expect(isStaleAppError(null)).toBe(false)
    })
})

describe('reloadForUpdate', () => {
    beforeEach(() => vi.unstubAllGlobals())

    it('reloads and keeps the chat message to resend once', () => {
        const { reload } = fakeWindow()
        expect(reloadForUpdate({ chatMessage: 'fix my phone screen' })).toBe(true)
        expect(reload).toHaveBeenCalledTimes(1)
        expect(takeChatResume()).toBe('fix my phone screen')
        expect(takeChatResume()).toBeNull()
    })

    it('never reloads twice within 30 s (no reload loop)', () => {
        const { reload } = fakeWindow()
        expect(reloadForUpdate()).toBe(true)
        expect(reloadForUpdate({ chatMessage: 'again' })).toBe(false)
        expect(reload).toHaveBeenCalledTimes(1)
        expect(takeChatResume()).toBeNull()
    })
})
