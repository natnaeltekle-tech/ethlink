'use client'

import { useEffect } from 'react'
import { BUILD_ID, fetchServerBuildId, isStaleAppError, reloadForUpdate } from '@/lib/app-update'

const CHECK_EVERY_MS = 10 * 60_000

/** Someone is typing or a dialog is open: don't yank the page away. */
function userIsBusy(): boolean {
    const el = document.activeElement
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable)) return true
    return !!document.querySelector('[role="dialog"][aria-modal="true"]')
}

/**
 * Keeps long-open pages (the Android app's WebView) on the current deploy:
 * - when the app comes back to the foreground (and every 10 min while visible),
 *   compares this page's build with the server's and reloads if it changed;
 * - if any Server Action call fails because the page is from an older deploy,
 *   reloads instead of leaving a button that silently does nothing.
 */
export function AppUpdateWatcher() {
    useEffect(() => {
        if (BUILD_ID === 'dev') return
        let checking = false
        let lastCheck = Date.now()

        const check = async (force = false) => {
            if (checking || document.visibilityState !== 'visible') return
            if (!force && Date.now() - lastCheck < CHECK_EVERY_MS) return
            checking = true
            lastCheck = Date.now()
            try {
                const serverId = await fetchServerBuildId()
                if (serverId && serverId !== 'dev' && serverId !== BUILD_ID && !userIsBusy()) reloadForUpdate()
            } finally {
                checking = false
            }
        }

        const onVisible = () => { if (document.visibilityState === 'visible') void check(true) }
        const onRejection = (e: PromiseRejectionEvent) => { if (isStaleAppError(e.reason)) reloadForUpdate() }
        const timer = window.setInterval(() => void check(), 60_000)

        document.addEventListener('visibilitychange', onVisible)
        window.addEventListener('focus', onVisible)
        document.addEventListener('resume', onVisible) // Capacitor: app back from background
        window.addEventListener('unhandledrejection', onRejection)
        return () => {
            window.clearInterval(timer)
            document.removeEventListener('visibilitychange', onVisible)
            window.removeEventListener('focus', onVisible)
            document.removeEventListener('resume', onVisible)
            window.removeEventListener('unhandledrejection', onRejection)
        }
    }, [])
    return null
}
