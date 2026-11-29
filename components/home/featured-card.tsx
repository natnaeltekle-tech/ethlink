'use client'

import { PhotoCountBadge } from '@/components/service/photo-gallery'
import { getServicePhotos } from '@/lib/service-image'
import { motion } from 'framer-motion'
import { Button } from '@/components/ui/button'
import { Star, MapPin } from 'lucide-react'
import { Haptics } from '@/lib/haptics'
import { useState } from 'react'
import { getServiceImageUrl } from '@/lib/service-image'
import { NewBadge } from '@/components/service/new-badge'

interface FeaturedCardProps {
  service: any
  onBookNow?: (serviceId: string) => void
}

export function FeaturedCard({ service, onBookNow }: FeaturedCardProps) {
  const [imageLoaded, setImageLoaded] = useState(false)
  const imageSrc = getServiceImageUrl(service)

  const handleBookNow = () => {
    Haptics.medium()
    if (onBookNow) {
      onBookNow(service.id)
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="relative w-full mb-6 rounded-2xl overflow-hidden bg-card border border-border"
    >
      <div className="relative aspect-[4/3] w-full bg-secondary/50 overflow-hidden">
        {!imageLoaded && (
          <div className="absolute inset-0 bg-gradient-to-r from-secondary via-secondary/50 to-secondary animate-pulse" />
        )}
        <img
          src={imageSrc}
          alt={service.title}
          className="w-full h-full object-cover"
          onLoad={() => setImageLoaded(true)}
        />

        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
        <div className="pointer-events-none absolute left-4 top-4 z-10 flex items-center gap-1.5">
          <NewBadge createdAt={service.created_at} reviewCount={service.review_count} />
          <PhotoCountBadge count={getServicePhotos(service).length} />
        </div>

        <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
          {service.avg_rating && service.avg_rating > 0 && (
            <div className="absolute top-4 right-4 bg-white/20 backdrop-blur-md px-3 py-1.5 rounded-full text-sm font-semibold flex items-center gap-1.5">
              <Star className="w-4 h-4 fill-yellow-400 text-yellow-400" />
              {service.avg_rating.toFixed(1)}
            </div>
          )}

          <h3 className="text-2xl font-bold mb-2 line-clamp-2 drop-shadow-lg">
            {service.title}
          </h3>

          <div className="flex items-center gap-2 mb-4 text-white/90">
            <MapPin className="w-4 h-4" />
            <span className="text-sm line-clamp-1">{service.location}</span>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-3xl font-bold">
                {service.price ? (
                  <>
                    ETB {service.price.toLocaleString()}
                    {['Hospitality', 'Hotels', 'Transport'].includes(service.category) && (
                      <span className="text-lg font-normal"> / night</span>
                    )}
                  </>
                ) : (
                  'Negotiable'
                )}
              </span>
            </div>

            <Button
              onClick={handleBookNow}
              className="bg-primary text-primary-foreground hover:bg-primary/90 px-6 py-3 rounded-full font-semibold shadow-lg shadow-primary/30 transition-all hover:scale-105"
            >
              Book Now
            </Button>
          </div>
        </div>
      </div>
    </motion.div>
  )
}
