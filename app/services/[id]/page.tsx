import { notFound } from 'next/navigation'
import { Metadata } from 'next'
import { getServicePhotos } from '@/lib/service-image'
import { createClient } from '@/lib/supabase/server'
import { getServiceDetails, getReviews, getFavoriteStatus, getPublicProviderInfo } from '@/lib/actions'
import DesktopServiceDetails from '@/components/desktop/DesktopServiceDetails'
import ServiceDetailsSplitter from '@/components/ServiceDetailsSplitter'

// Opt out of static generation since the page uses cookies for auth
export const dynamic = 'force-dynamic'

interface ServicePageProps {
    params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: ServicePageProps): Promise<Metadata> {
    const { id } = await params
    const service = await getServiceDetails(id)

    if (!service) {
        return {
            title: 'Service Not Found',
        }
    }

    return {
        title: `${service.title} | Eth-Links`,
        description: `Check out this service in ${service.location} for ${service.price} ETB.`,
        openGraph: {
            title: `${service.title} | Eth-Links`,
            description: `Check out this service in ${service.location} for ${service.price} ETB.`,
            images: getServicePhotos(service).slice(0, 1).map((url) => ({ url })),
        },
    }
}

export default async function ServicePage({ params }: ServicePageProps) {
    const { id } = await params
    const supabase = await createClient()
    let user = null
    try {
        const { data } = await supabase.auth.getUser()
        user = data.user
    } catch {
        // Expired/corrupt session — render as guest
    }

    const service = await getServiceDetails(id)

    if (!service) {
        notFound()
    }

    // Fetch reviews and favorite status in parallel
    const [reviews, isFavorite] = await Promise.all([
        getReviews(id),
        getFavoriteStatus(id)
    ])

    // Fetch public provider info
    const provider = service.user_id ? await getPublicProviderInfo(service.user_id) : null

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
