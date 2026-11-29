'use client'

import { useRef, useState } from 'react'
import { ImagePlus, Loader2, Star, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { compressImage, fileExtension, UnsupportedImageError } from '@/lib/client-image'
import { MAX_SERVICE_PHOTOS, serviceImageStorageKey } from '@/lib/service-image'

const MAX_PHOTOS = MAX_SERVICE_PHOTOS
const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif'
const isPhoto = (f: File) => f.type.startsWith('image/') || /\.(hei[cf])$/i.test(f.name)

/**
 * Multi-photo portfolio upload to the public service-images bucket under
 * "{userId}/portfolio/…". The first photo is the listing cover.
 * Submits each public URL as a hidden "gallery" input.
 *
 * Photos uploaded in this session and removed before saving are deleted from
 * storage right away; photos that were already saved on the listing are deleted
 * by the server when the edit is saved (so cancelling the edit keeps them).
 */
export function PortfolioUploader({ userId, onChange, initial = [] }: { userId: string; onChange?: (urls: string[]) => void; initial?: string[] }) {
    const [urls, setUrls] = useState<string[]>(initial)
    const [busy, setBusy] = useState(0)
    const [error, setError] = useState<string | null>(null)
    const inputRef = useRef<HTMLInputElement>(null)

    const update = (next: string[]) => { setUrls(next); onChange?.(next) }

    const handleFiles = async (files: FileList | null) => {
        if (!files?.length) return
        setError(null)
        const room = MAX_PHOTOS - urls.length
        const photos = Array.from(files).filter(isPhoto)
        const picked = photos.slice(0, room)
        const messages: string[] = []
        if (photos.length < files.length) messages.push('Only photos can be added.')
        if (photos.length > room) messages.push(`Up to ${MAX_PHOTOS} photos per listing.`)
        setBusy(picked.length)

        const supabase = createClient()
        const uploaded: string[] = []
        for (const original of picked) {
            try {
                const file = await compressImage(original, 1280, 0.75, { requireWebImage: true })
                if (file.size > 5 * 1024 * 1024) throw new Error('too large')
                const key = `${userId}/portfolio/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${fileExtension(file)}`
                const { error: upErr } = await supabase.storage.from('service-images').upload(key, file, { contentType: file.type })
                if (upErr) throw upErr
                uploaded.push(supabase.storage.from('service-images').getPublicUrl(key).data.publicUrl)
            } catch (e) {
                console.error('[portfolio] upload failed', e)
                messages.push(e instanceof UnsupportedImageError ? e.message
                    : e instanceof Error && e.message === 'too large' ? `“${original.name}” is too large (max 5 MB).`
                        : 'Some photos failed to upload. Check your connection and try again.')
            } finally {
                setBusy((n) => Math.max(0, n - 1))
            }
        }
        setError(messages.length ? [...new Set(messages)].join(' ') : null)
        update([...urls, ...uploaded])
    }

    const remove = (i: number) => {
        const url = urls[i]
        update(urls.filter((_, idx) => idx !== i))
        // Never saved on the listing → nothing references it: delete the file now.
        const key = serviceImageStorageKey(url)
        if (!initial.includes(url) && key?.startsWith(`${userId}/`)) {
            void createClient().storage.from('service-images').remove([key]).catch(() => { /* best effort */ })
        }
    }
    const makeCover = (i: number) => update([urls[i], ...urls.filter((_, idx) => idx !== i)])

    return (
        <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {urls.map((url, i) => (
                    <div key={url} className="relative aspect-square overflow-hidden rounded-lg bg-muted">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt={`Portfolio photo ${i + 1}`} className="h-full w-full object-cover" loading="lazy" />
                        {i === 0 ? (
                            <span className="absolute left-1 top-1 rounded bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">Cover</span>
                        ) : (
                            <button type="button" onClick={() => makeCover(i)} aria-label="Make cover photo"
                                className="absolute left-1 top-1 rounded-full bg-black/60 p-1 text-white">
                                <Star className="h-3 w-3" />
                            </button>
                        )}
                        <button type="button" onClick={() => remove(i)} aria-label="Remove photo"
                            className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white">
                            <X className="h-3 w-3" />
                        </button>
                        <input type="hidden" name="gallery" value={url} />
                    </div>
                ))}
                {Array.from({ length: busy }).map((_, i) => (
                    <div key={`busy-${i}`} className="flex aspect-square items-center justify-center rounded-lg bg-muted">
                        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                ))}
                {urls.length + busy < MAX_PHOTOS && (
                    <button type="button" onClick={() => inputRef.current?.click()}
                        className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-border text-xs text-muted-foreground hover:bg-secondary/40">
                        <ImagePlus className="h-6 w-6" />
                        Add photos
                    </button>
                )}
            </div>
            <p className="text-xs text-muted-foreground">{urls.length}/{MAX_PHOTOS} photos · first photo is the cover · JPEG, PNG or WebP</p>
            {error && <p className="text-xs text-red-500">{error}</p>}
            <input ref={inputRef} type="file" accept={ACCEPT} multiple className="hidden"
                onChange={(e) => { void handleFiles(e.target.files); e.target.value = '' }} />
        </div>
    )
}
