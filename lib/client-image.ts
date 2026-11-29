/** Thrown when a photo can't be read in this browser (e.g. iPhone HEIC on Android/Chrome). */
export class UnsupportedImageError extends Error {
    constructor(fileName: string) {
        super(`“${fileName}” is in a format this phone’s browser can’t open (usually iPhone HEIC). On iPhone: Settings → Camera → Formats → “Most Compatible”, or share the photo as JPEG and try again.`)
        this.name = 'UnsupportedImageError'
    }
}

const WEB_SAFE = /^image\/(jpeg|png|webp)$/

/**
 * Shrink a photo in the browser before upload (mobile-data friendly).
 * Long edge capped at `maxEdge` (default 1280 px), re-encoded as JPEG at `quality` (0.75).
 *
 * - PDFs and non-images are returned untouched (ID documents).
 * - `requireWebImage`: the result must be JPEG/PNG/WebP (listing photos, avatars — the
 *   bucket only accepts those). A HEIC/other photo the browser can't decode throws
 *   UnsupportedImageError instead of uploading something nobody can view.
 * - Otherwise, if compression fails or wouldn't help, the original file is returned.
 */
export async function compressImage(file: File, maxEdge = 1280, quality = 0.75, opts: { requireWebImage?: boolean } = {}): Promise<File> {
    if (!file.type.startsWith('image/') && !/\.(hei[cf])$/i.test(file.name)) return file
    const fallback = () => {
        if (opts.requireWebImage && !WEB_SAFE.test(file.type)) throw new UnsupportedImageError(file.name)
        return file
    }
    if (typeof window === 'undefined' || typeof createImageBitmap !== 'function') return fallback()

    let bitmap: ImageBitmap
    try {
        bitmap = await createImageBitmap(file) // Safari can decode HEIC; Chrome on Android usually can't
    } catch {
        return fallback()
    }
    try {
        const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
        const width = Math.round(bitmap.width * scale)
        const height = Math.round(bitmap.height * scale)

        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) return fallback()
        ctx.fillStyle = '#ffffff' // transparent PNGs → white, not black, as JPEG
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(bitmap, 0, 0, width, height)

        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
        if (!blob) return fallback()
        // Keep the original only if it's already a small web image; HEIC etc. always become JPEG.
        if (blob.size >= file.size && WEB_SAFE.test(file.type)) return file
        return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
    } catch {
        return fallback()
    } finally {
        bitmap.close?.()
    }
}

/** Safe file extension for storage keys. */
export function fileExtension(file: File): string {
    if (file.type === 'application/pdf') return 'pdf'
    if (file.type === 'image/jpeg') return 'jpg'
    if (file.type === 'image/png') return 'png'
    if (file.type === 'image/webp') return 'webp'
    const fromName = (file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '')
    return fromName.slice(0, 5) || 'jpg'
}
