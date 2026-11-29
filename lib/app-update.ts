import { unstable_isUnrecognizedActionError } from 'next/navigation'

/**
 * After a deploy, a page that was already open (the Android app keeps its WebView
 * alive for days) still calls the previous build's Server Action IDs, which the new
 * server rejects. The fix is a reload, which loads the new build.
 */

/** Build this page was loaded from (set in next.config.mjs). */
export const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID || 'dev'

const RELOADED_AT = 'ethlink:update-reloaded-at'
const CHAT_RESUME = 'ethlink:chat-resume'

/** The server no longer knows this page's Server Action: the page is from an older (or newer) deploy. */
export function isStaleAppError(e: unknown): boolean {
    if (unstable_isUnrecognizedActionError(e)) return true
    const msg = e instanceof Error ? e.message : typeof e === 'string' ? e : ''
    return /Server Action .*(was not found|older or newer deployment)/i.test(msg)
}

function session(): Storage | null {
    try { return typeof window === 'undefined' ? null : window.sessionStorage } catch { return null }
}

/**
 * Reload to pick up the new build. Returns false (and does nothing) if we already
 * reloaded in the last 30 s, so a persistent problem can never cause a reload loop.
 */
export function reloadForUpdate(opts: { chatMessage?: string } = {}): boolean {
    if (typeof window === 'undefined') return false
    const s = session()
    const last = Number(s?.getItem(RELOADED_AT) || 0)
    if (Date.now() - last < 30_000) return false
    try {
        s?.setItem(RELOADED_AT, String(Date.now()))
        if (opts.chatMessage) s?.setItem(CHAT_RESUME, opts.chatMessage)
    } catch { /* storage full/blocked: still reload */ }
    window.location.reload()
    return true
}

/** Chat message to resend after an update reload (read once). */
export function takeChatResume(): string | null {
    const s = session()
    const text = s?.getItem(CHAT_RESUME) ?? null
    if (text) s?.removeItem(CHAT_RESUME)
    return text
}

/** Ask the server which build it is serving; null if unknown/offline. */
export async function fetchServerBuildId(): Promise<string | null> {
    try {
        const res = await fetch('/api/version', { cache: 'no-store' })
        if (!res.ok) return null
        const { id } = (await res.json()) as { id?: string }
        return id || null
    } catch {
        return null
    }
}
