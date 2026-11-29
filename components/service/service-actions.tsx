'use client'

import { Share2, Heart } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { useSaveService } from '@/components/service/favorite-heart'
import { cn } from '@/lib/utils'

interface ServiceActionsProps {
    serviceId: string
    title: string
    initialIsFavorite: boolean
    isLoggedIn: boolean
}

export function ServiceActions({ serviceId, title, initialIsFavorite, isLoggedIn }: ServiceActionsProps) {
    const { saved: isFavorite, busy: isPending, toggle: handleToggleFavorite } = useSaveService(serviceId, initialIsFavorite, isLoggedIn)

    const handleShare = async () => {
        const shareData = {
            title: title,
            text: 'Check out this service on Eth-Links!',
            url: window.location.href,
        }

        try {
            if (navigator.share) {
                await navigator.share(shareData)
            } else {
                await navigator.clipboard.writeText(window.location.href)
                toast.success('Link copied to clipboard!')
            }
        } catch (err) {
            if ((err as Error).name !== 'AbortError') {
                try {
                    await navigator.clipboard.writeText(window.location.href)
                    toast.success('Link copied to clipboard!')
                } catch (copyErr) {
                    toast.error('Failed to share or copy link')
                }
            }
        }
    }

    return (
        <div className="flex items-center gap-2">
            <Button
                variant="outline"
                size="icon"
                onClick={handleShare}
                title="Share"
            >
                <Share2 className="w-5 h-5" />
            </Button>
            <Button
                variant="outline"
                size="icon"
                onClick={() => void handleToggleFavorite()}
                disabled={isPending}
                title={isFavorite ? 'Remove from saved' : 'Save'}
                aria-label={isFavorite ? 'Remove from saved' : 'Save service'}
                aria-pressed={isFavorite}
                className={cn(isFavorite && "text-red-500 hover:text-red-600")}
            >
                <Heart className={cn("w-5 h-5", isFavorite && "fill-current")} />
            </Button>
        </div>
    )
}
