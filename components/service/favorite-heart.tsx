'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Heart } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { setFavorite } from '@/lib/actions'
import { cn } from '@/lib/utils'

/** IDs of services the signed-in user has saved (empty when signed out). */
export function useFavoriteIds() {
    const [ids, setIds] = useState<Set<string>>(new Set())
    const [signedIn, setSignedIn] = useState(false)
    useEffect(() => {
        const supabase = createClient()
        let alive = true
        ;(async () => {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user || !alive) return
            setSignedIn(true)
            const { data } = await supabase.from('favorites').select('service_id').eq('user_id', user.id)
            if (alive) setIds(new Set((data ?? []).map((f) => f.service_id).filter((x): x is string => !!x)))
        })().catch(() => {})
        return () => { alive = false }
    }, [])
    return { ids, setIds, signedIn }
}

/**
 * Save / unsave one service with an optimistic heart. Signed-out users are sent
 * to sign in (and come back here); failures revert the heart and say so.
 */
export function useSaveService(serviceId: string, initialSaved: boolean, signedIn: boolean) {
    const router = useRouter()
    const pathname = usePathname()
    const [saved, setSaved] = useState(initialSaved)
    const [busy, setBusy] = useState(false)
    const latest = useRef(0)
    useEffect(() => { setSaved(initialSaved) }, [initialSaved])

    const goToLogin = useCallback(() => {
        toast.message('Sign in to save services')
        router.push(`/auth/login?next=${encodeURIComponent(pathname || `/services/${serviceId}`)}`)
    }, [router, pathname, serviceId])

    const toggle = useCallback(async () => {
        if (!signedIn) return goToLogin()
        const next = !saved
        const call = ++latest.current
        setSaved(next)
        setBusy(true)
        try {
            const r = await setFavorite(serviceId, next)
            if (call !== latest.current) return // a newer tap already won
            if (!r.ok) {
                setSaved(!next)
                if (r.needsLogin) return goToLogin()
                toast.error(r.error)
                return
            }
            if (next) toast.success('Saved', { action: { label: 'View saved', onClick: () => router.push('/saved') } })
            else toast.success('Removed from saved')
        } catch {
            if (call === latest.current) { setSaved(!next); toast.error('Could not update saved services. Check your connection.') }
        } finally {
            if (call === latest.current) setBusy(false)
        }
    }, [signedIn, saved, serviceId, goToLogin, router])

    return { saved, busy, toggle }
}

export function FavoriteHeart({ serviceId, saved, signedIn, onChange, className }: {
    serviceId: string; saved: boolean; signedIn: boolean; onChange: (saved: boolean) => void; className?: string
}) {
    const router = useRouter()
    const [busy, setBusy] = useState(false)
    return (
        <button
            type="button"
            aria-label={saved ? 'Remove from saved' : 'Save service'}
            aria-pressed={saved}
            disabled={busy}
            className={cn('rounded-full bg-black/50 p-2 text-white backdrop-blur-md', className)}
            onClick={async (e) => {
                e.preventDefault()
                e.stopPropagation()
                if (!signedIn) { toast.message('Sign in to save services'); return router.push(`/auth/login?next=/services/${serviceId}`) }
                setBusy(true)
                onChange(!saved)
                try {
                    const r = await setFavorite(serviceId, !saved)
                    if (!r.ok) throw new Error(r.error)
                    onChange(r.isFavorite)
                    if (r.isFavorite) toast.success('Saved', { action: { label: 'View saved', onClick: () => router.push('/saved') } })
                    else toast.success('Removed from saved')
                } catch {
                    onChange(saved)
                    toast.error('Could not update saved services')
                } finally {
                    setBusy(false)
                }
            }}
        >
            <Heart className={cn('h-5 w-5 transition-colors', saved && 'fill-red-500 text-red-500')} />
        </button>
    )
}
