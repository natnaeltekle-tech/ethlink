'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Images, X } from 'lucide-react'
import { DEFAULT_SERVICE_IMAGE } from '@/lib/constants'
import { useBackHandler } from '@/lib/native/back-handler'
import { cn } from '@/lib/utils'

/** Photos are pre-compressed on upload, so plain <img> is fast and works for any host. */
function Photo({ src, alt, eager, fit = 'cover' }: { src: string; alt: string; eager?: boolean; fit?: 'cover' | 'contain' }) {
    return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
            src={src}
            alt={alt}
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            draggable={false}
            onError={(e) => { if (!e.currentTarget.src.endsWith(DEFAULT_SERVICE_IMAGE)) e.currentTarget.src = DEFAULT_SERVICE_IMAGE }}
            className={cn('h-full w-full select-none', fit === 'cover' ? 'object-cover' : 'object-contain')}
        />
    )
}

/** Index of the slide currently in view of a horizontal scroll-snap strip. */
function useSlideIndex(ref: React.RefObject<HTMLDivElement | null>, count: number, active = true) {
    const [index, setIndex] = useState(0)
    useEffect(() => {
        const el = ref.current
        if (!active || !el) return
        let frame = 0
        const onScroll = () => {
            cancelAnimationFrame(frame)
            frame = requestAnimationFrame(() => {
                const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth))
                setIndex(Math.max(0, Math.min(count - 1, i)))
            })
        }
        el.addEventListener('scroll', onScroll, { passive: true })
        onScroll()
        return () => { el.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
    }, [ref, count, active])
    return index
}

const scrollToSlide = (el: HTMLDivElement | null, i: number, smooth = true) =>
    el?.scrollTo({ left: i * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' })

/**
 * Swipeable photo strip (native CSS scroll-snap: smooth on phones and in the
 * Android WebView, no JS gestures). Dots + "2/6" counter; tap opens full screen.
 */
export function PhotoCarousel({ photos, title, className, counterClassName, dotsClassName }: {
    photos: string[]
    title: string
    className?: string
    counterClassName?: string
    dotsClassName?: string
}) {
    const list = photos.length ? photos : [DEFAULT_SERVICE_IMAGE]
    const stripRef = useRef<HTMLDivElement>(null)
    const index = useSlideIndex(stripRef, list.length)
    const [viewer, setViewer] = useState<number | null>(null)

    return (
        <div className={cn('relative overflow-hidden bg-muted', className)}>
            <div ref={stripRef} className="flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain scrollbar-hide" aria-roledescription="carousel" aria-label={`${title} photos`}>
                {list.map((src, i) => (
                    <button key={`${src}-${i}`} type="button" onClick={() => photos.length && setViewer(i)}
                        className="relative h-full w-full shrink-0 snap-center snap-always" aria-label={`Open photo ${i + 1} of ${list.length}`}>
                        <Photo src={src} alt={`${title} — photo ${i + 1}`} eager={i === 0} />
                    </button>
                ))}
            </div>
            {list.length > 1 && (
                <>
                    <span className={cn('pointer-events-none absolute right-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold tabular-nums text-white backdrop-blur-sm', counterClassName ?? 'bottom-3')}>
                        {index + 1}/{list.length}
                    </span>
                    <div className={cn('pointer-events-none absolute inset-x-0 flex justify-center gap-1.5', dotsClassName ?? 'bottom-3')} aria-hidden="true">
                        {list.map((_, i) => (
                            <span key={i} className={cn('h-1.5 rounded-full bg-white shadow transition-all', i === index ? 'w-4 opacity-100' : 'w-1.5 opacity-60')} />
                        ))}
                    </div>
                </>
            )}
            <PhotoLightbox photos={photos} title={title} start={viewer} onClose={(last) => { setViewer(null); if (last != null) scrollToSlide(stripRef.current, last, false) }} />
        </div>
    )
}

/** Full-screen viewer: swipe between photos, arrows on desktop, Esc / back button closes. */
export function PhotoLightbox({ photos, title, start, onClose }: {
    photos: string[]
    title: string
    /** Photo to open at, or null when closed */
    start: number | null
    onClose: (lastIndex: number | null) => void
}) {
    const open = start != null && photos.length > 0
    const stripRef = useRef<HTMLDivElement>(null)
    const index = useSlideIndex(stripRef, photos.length, open)
    // Handlers registered once per opening read the live position through refs
    const indexRef = useRef(index)
    indexRef.current = index
    const onCloseRef = useRef(onClose)
    onCloseRef.current = onClose
    const close = useCallback(() => onCloseRef.current(indexRef.current), [])
    useBackHandler(close, open)

    useEffect(() => {
        if (!open) return
        // Jump to the tapped photo before the first paint of the viewer
        requestAnimationFrame(() => scrollToSlide(stripRef.current, start ?? 0, false))
        const prev = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') close()
            if (e.key === 'ArrowRight') scrollToSlide(stripRef.current, Math.min(photos.length - 1, indexRef.current + 1))
            if (e.key === 'ArrowLeft') scrollToSlide(stripRef.current, Math.max(0, indexRef.current - 1))
        }
        window.addEventListener('keydown', onKey)
        return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, start])

    if (!open || typeof document === 'undefined') return null
    return createPortal(
        <div role="dialog" aria-modal="true" aria-label={`${title} photos`} className="fixed inset-0 z-[200] flex flex-col bg-black">
            <div className="flex shrink-0 items-center justify-between px-4 pb-2 pt-[calc(env(safe-area-inset-top)+12px)] text-white">
                <span className="rounded-full bg-white/10 px-3 py-1 text-sm font-semibold tabular-nums">{index + 1}/{photos.length}</span>
                <button type="button" onClick={close} aria-label="Close photos" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20">
                    <X className="h-6 w-6" />
                </button>
            </div>
            <div className="relative min-h-0 flex-1">
                <div ref={stripRef} className="flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-contain scrollbar-hide">
                    {photos.map((src, i) => (
                        <div key={`${src}-${i}`} className="h-full w-full shrink-0 snap-center snap-always px-2">
                            <Photo src={src} alt={`${title} — photo ${i + 1}`} eager={Math.abs(i - (start ?? 0)) <= 1} fit="contain" />
                        </div>
                    ))}
                </div>
                {index > 0 && (
                    <button type="button" aria-label="Previous photo" onClick={() => scrollToSlide(stripRef.current, index - 1)}
                        className="absolute left-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 md:flex">
                        <ChevronLeft className="h-6 w-6" />
                    </button>
                )}
                {index < photos.length - 1 && (
                    <button type="button" aria-label="Next photo" onClick={() => scrollToSlide(stripRef.current, index + 1)}
                        className="absolute right-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 md:flex">
                        <ChevronRight className="h-6 w-6" />
                    </button>
                )}
            </div>
            {photos.length > 1 && (
                <div className="flex shrink-0 justify-center gap-1.5 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3" aria-hidden="true">
                    {photos.map((_, i) => (
                        <span key={i} className={cn('h-1.5 rounded-full bg-white transition-all', i === index ? 'w-4' : 'w-1.5 opacity-50')} />
                    ))}
                </div>
            )}
        </div>,
        document.body,
    )
}

/** Small "📷 6" pill for listing cards (only when there is more than one photo). */
export function PhotoCountBadge({ count, className }: { count: number; className?: string }) {
    if (count < 2) return null
    return (
        <span className={cn('pointer-events-none inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm', className)}
            aria-label={`${count} photos`}>
            <Images className="h-3 w-3" aria-hidden="true" />{count}
        </span>
    )
}
