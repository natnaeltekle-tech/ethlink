import { notFound } from 'next/navigation'
import { Metadata } from 'next'
import { getServicePhotos } from '@/lib/service-image'
import { DEFAULT_SHARE_IMAGE } from '@/lib/base-url'
import { createClient } from '@/lib/supabase/server'
import { getServiceDetails, getReviews, getFavoriteStatus, getPublicProviderInfo } from '@/lib/actions'
import DesktopServiceDetails from '@/components/desktop/DesktopServiceDetails'
import ServiceDetailsSplitter from '@/components/ServiceDetailsSplitter'

// Opt out of static generation since the page uses cookies for auth
export const dynamic = 'force-dynamic'

interface ServicePageProps {
    params: Promise<{ id: string }>
}

const plain = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()

function summary(service: { title: string; description?: string | null; location?: string | null; price?: number | null; category?: string | null }): string {
    const price = service.price != null ? `${Number(service.price).toLocaleString('en-US')} ETB` : null
    const facts = [service.category, service.location ? `in ${service.location}` : null, price ? `from ${price}` : null].filter(Boolean).join(' · ')
    const body = plain(service.description)
    const text = body ? `${body}${facts ? ` — ${facts}` : ''}` : `${service.title}${facts ? ` — ${facts}` : ''}. Book on Eth-Links with Chapa escrow protection.`
    return text.length > 160 ? `${text.slice(0, 157).trimEnd()}…` : text
}

export async function generateMetadata({ params }: ServicePageProps): Promise<Metadata> {
    const { id } = await params
    const service = await getServiceDetails(id)

    if (!service) {
        return { title: 'Service not found', robots: { index: false } }
    }

    const path = `/services/${service.id}`
    const description = summary(service)
    const photo = getServicePhotos(service)[0]
    const images = photo ? [{ url: photo, alt: service.title }] : [DEFAULT_SHARE_IMAGE]

    return {
        title: service.title,
        description,
        alternates: { canonical: path },
        openGraph: { type: 'website', siteName: 'Eth-Links', url: path, title: `${service.title} | Eth-Links`, description, images },
        twitter: { card: 'summary_large_image', title: `${service.title} | Eth-Links`, description, images },
        // Inactive listings stay reachable for past customers but out of search results.
        robots: service.is_active === false ? { index: false, follow: true } : undefined,
    }
}

export default async function ServicePage({ params }: ServicePageProps) {
    const { id } = await params
    const supabase = await createClient()

    // Session check and the (request-cached) service read run together.
    const [user, service] = await Promise.all([
        supabase.auth.getUser().then(({ data }) => data.user).catch(() => null), // expired/corrupt session → guest
        getServiceDetails(id),
    ])

    if (!service) {
        notFound()
    }

    // Everything else needs only the ids: one parallel round-trip instead of a chain.
    const [reviews, isFavorite, provider] = await Promise.all([
        getReviews(id),
        getFavoriteStatus(id),
        service.user_id ? getPublicProviderInfo(service.user_id) : Promise.resolve(null),
    ])

    const reviewCount = reviews.length
    const averageRating = reviewCount > 0
        ? reviews.reduce((acc: any, review: any) => acc + review.rating, 0) / reviewCount
        : 0

    return (
        <ServiceDetailsSplitter
            service={service}
            reviews={reviews}
            isFavorite={isFavorite}
            user={user}
            provider={provider}
            averageRating={averageRating}
            reviewCount={reviewCount}
            desktopDetails={
                <DesktopServiceDetails
                    service={service}
                    reviews={reviews}
                    isFavorite={isFavorite}
                    user={user}
                    provider={provider}
                    averageRating={averageRating}
                    reviewCount={reviewCount}
                />
            }
        />
    )
}
