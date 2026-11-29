'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ImagePlus, Images } from 'lucide-react'
import { DEFAULT_SERVICE_IMAGE } from '@/lib/constants'
import { PhotoCarousel, PhotoLightbox } from '@/components/service/photo-gallery'
import { cn } from '@/lib/utils'

interface ServiceGalleryProps {
    /** All photos, cover first — from getServicePhotos(service) */
    photos: string[]
    title: string
    isOwner?: boolean
    serviceId?: string
}

/**
 * Listing photos on the desktop/web service page.
 * Narrow screens: the same swipeable carousel as the app. Wide screens: cover +
 * up to 4 thumbnails ("+N" on the last), any photo opens the full-screen viewer.
 * Owners manage photos in the edit form ("Edit photos").
 */
export function ServiceGallery({ photos, title, isOwner, serviceId }: ServiceGalleryProps) {
    const [viewer, setViewer] = useState<number | null>(null)
    const list = photos.length ? photos : [DEFAULT_SERVICE_IMAGE]
    const thumbs = list.slice(1, 5)
    const hidden = list.length - 5

    const editLink = isOwner && serviceId ? (
        <Link href={`/services/${serviceId}/edit`}
            className="absolute right-3 top-3 z-10 inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-black/70 px-4 text-sm font-semibold text-white backdrop-blur-sm hover:bg-black/80">
            <ImagePlus className="h-4 w-4" />Edit photos
        </Link>
    ) : null

    return (
        <div className="relative mb-6">
            <div className="relative md:hidden">
                <PhotoCarousel photos={photos} title={title} className="-mx-4 aspect-[4/3] sm:mx-0 sm:rounded-xl" />
                {editLink}
            </div>

            <div className={cn('relative hidden h-[460px] gap-2 overflow-hidden rounded-xl md:grid', thumbs.length ? 'grid-cols-2' : 'grid-cols-1')}>
                {editLink}
                <button type="button" onClick={() => photos.length && setViewer(0)} className="group relative h-full overflow-hidden bg-muted" aria-label={`Open photo 1 of ${list.length}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={list[0]} alt={`${title} — photo 1`} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                </button>
                {thumbs.length > 0 && (
                    <div className={cn('grid h-full gap-2', thumbs.length > 1 ? 'grid-cols-2' : 'grid-cols-1', thumbs.length > 2 ? 'grid-rows-2' : 'grid-rows-1')}>
                        {thumbs.map((src, i) => (
                            <button key={`${src}-${i}`} type="button" onClick={() => setViewer(i + 1)}
                                className={cn('group relative h-full overflow-hidden bg-muted', thumbs.length === 3 && i === 0 && 'row-span-2')}
                                aria-label={`Open photo ${i + 2} of ${list.length}`}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={src} alt={`${title} — photo ${i + 2}`} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                                {i === thumbs.length - 1 && hidden > 0 && (
                                    <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-lg font-bold text-white">+{hidden}</span>
                                )}
                            </button>
                        ))}
                    </div>
                )}
                {list.length > 1 && (
                    <button type="button" onClick={() => setViewer(0)}
                        className="absolute bottom-3 right-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-black/70 px-3 text-sm font-semibold text-white backdrop-blur-sm hover:bg-black/80">
                        <Images className="h-4 w-4" />Show all {list.length} photos
                    </button>
                )}
            </div>
            <PhotoLightbox photos={photos} title={title} start={viewer} onClose={() => setViewer(null)} />
        </div>
    )
}
