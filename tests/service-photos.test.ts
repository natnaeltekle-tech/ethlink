import { describe, expect, it } from 'vitest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://proj.supabase.co'
const { getServicePhotos, serviceImageStorageKey, MAX_SERVICE_PHOTOS } = await import('@/lib/service-image')
const { compressImage, UnsupportedImageError } = await import('@/lib/client-image')

const PUB = 'https://proj.supabase.co/storage/v1/object/public/service-images/'

describe('getServicePhotos (gallery → images → image_url)', () => {
    it('uses gallery when present, cover first', () => {
        expect(getServicePhotos({ gallery: [`${PUB}u/a.jpg`, `${PUB}u/b.jpg`], images: ['old.jpg'], image_url: `${PUB}u/a.jpg` }))
            .toEqual([`${PUB}u/a.jpg`, `${PUB}u/b.jpg`])
    })
    it('legacy listings: falls back to images[], then image_url', () => {
        expect(getServicePhotos({ gallery: [], images: ['u/x.jpg', 'u/y.jpg'] })).toEqual([`${PUB}u/x.jpg`, `${PUB}u/y.jpg`])
        expect(getServicePhotos({ gallery: null, images: null, image_url: 'https://cdn.example/p.jpg' })).toEqual(['https://cdn.example/p.jpg'])
        expect(getServicePhotos({})).toEqual([])
        expect(getServicePhotos(null)).toEqual([])
    })
    it('drops blanks and duplicates, caps at 8', () => {
        const ten = Array.from({ length: 10 }, (_, i) => `${PUB}u/${i}.jpg`)
        expect(getServicePhotos({ gallery: [...ten, ten[0], '', 'null'] })).toHaveLength(MAX_SERVICE_PHOTOS)
        expect(getServicePhotos({ gallery: [`${PUB}u/a.jpg`, `${PUB}u/a.jpg`] })).toHaveLength(1)
    })
    it('handles JSON-string galleries from old rows', () => {
        expect(getServicePhotos({ gallery: '["u/a.jpg","u/b.jpg"]' })).toEqual([`${PUB}u/a.jpg`, `${PUB}u/b.jpg`])
    })
})

describe('serviceImageStorageKey', () => {
    it('extracts the object key from a public URL', () => {
        expect(serviceImageStorageKey(`${PUB}user-1/portfolio/1-abc.jpg`)).toBe('user-1/portfolio/1-abc.jpg')
        expect(serviceImageStorageKey(`${PUB}user-1/portfolio/a%20b.jpg?t=1`)).toBe('user-1/portfolio/a b.jpg')
    })
    it('rejects other buckets, other hosts and path tricks', () => {
        expect(serviceImageStorageKey('https://proj.supabase.co/storage/v1/object/public/provider-kyc/u/id.jpg')).toBeNull()
        expect(serviceImageStorageKey('https://images.unsplash.com/photo.jpg')).toBeNull()
        expect(serviceImageStorageKey(`${PUB}user-1/../user-2/x.jpg`)).toBeNull()
    })
})

describe('compressImage format guard', () => {
    it('rejects HEIC the browser cannot decode with a helpful message', async () => {
        const heic = new File([new Uint8Array([1, 2, 3])], 'IMG_0001.HEIC', { type: 'image/heic' })
        await expect(compressImage(heic, 1280, 0.75, { requireWebImage: true })).rejects.toBeInstanceOf(UnsupportedImageError)
        await expect(compressImage(heic, 1280, 0.75, { requireWebImage: true })).rejects.toThrow(/Most Compatible/)
    })
    it('passes JPEG/PNG/WebP and PDFs (ID documents) through when it cannot compress', async () => {
        const jpg = new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' })
        const pdf = new File([new Uint8Array([1])], 'id.pdf', { type: 'application/pdf' })
        await expect(compressImage(jpg, 1280, 0.75, { requireWebImage: true })).resolves.toBe(jpg)
        await expect(compressImage(pdf)).resolves.toBe(pdf)
    })
})
