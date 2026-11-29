import React, { useEffect, useState } from 'react';
import { useSaveService } from '@/components/service/favorite-heart';
import { PhotoCarousel } from '@/components/service/photo-gallery';
import { getServicePhotos } from '@/lib/service-image';
import { getReviewableBookings } from '@/lib/actions/dashboard';
import Link from 'next/link'
import { TrustBadges } from '@/components/provider/trust-badges'
import { ServiceBookingInfo } from '@/components/service/service-booking-info'
import { formatPrice } from '@/lib/provider-screening';
import { 
  ChevronLeft, Share, Heart, MapPin, Star, 
  Wifi, Waves, Shield, Dumbbell, MessageSquare, Edit2,
  Car, Snowflake, Laptop, UtensilsCrossed, Plane, CheckCircle2
} from 'lucide-react';
import MobileChatRoom from './MobileChatRoom';
import MobileReviewForm from './MobileReviewForm';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { OwnListingNotice } from '@/components/service/own-listing-notice';

interface MobileServiceDetailsProps {
    service: any;
    reviews: any[];
    provider: any;
    averageRating: number;
    reviewCount: number;
    isFavorite?: boolean;
    currentUser?: any;
}

export default function MobileServiceDetails({ 
    service, 
    reviews, 
    provider,
    averageRating,
    reviewCount,
    isFavorite = false,
    currentUser
}: MobileServiceDetailsProps) {
    const router = useRouter();
    // You can't book your own service (manage it in provider mode instead).
    const isOwnListing = Boolean(currentUser?.id && service?.user_id && currentUser.id === service.user_id);
    const [showChat, setShowChat] = useState(false);
    const [showReviewForm, setShowReviewForm] = useState(false);
    const [reviewBookingId, setReviewBookingId] = useState<string | null>(null);
    useEffect(() => {
        if (!service?.id) return;
        getReviewableBookings(service.id).then((rows) => setReviewBookingId(rows[0]?.id ?? null)).catch(() => {});
    }, [service?.id]);
    const { saved: isSaved, busy: saveBusy, toggle: toggleSaved } = useSaveService(service.id, isFavorite, Boolean(currentUser?.id));
    
    const photos = getServicePhotos(service);

    const handleShare = async () => {
        try {
            if (navigator.share) {
                await navigator.share({ url: window.location.href, title: service?.title });
            } else if (navigator.clipboard) {
                await navigator.clipboard.writeText(window.location.href);
                toast.success('Link copied to clipboard!');
            }
        } catch (e) {
            console.log('Share error', e);
        }
    };

    const activeProvider = provider || { id: service?.user_id, first_name: 'Provider', full_name: 'Provider' };
    const providerDisplayName = activeProvider.full_name || [activeProvider.first_name, activeProvider.last_name].filter(Boolean).join(' ') || 'Provider';

    if (showChat && activeProvider.id) {
        return (
            <div className="fixed inset-0 z-[100] bg-black">
                <MobileChatRoom 
                    serviceId={service.id} 
                    providerId={activeProvider.id} 
                    providerName={providerDisplayName} 
                    providerAvatar={activeProvider.avatar_url}
                    providerIsVerified={activeProvider.is_verified}
                    providerHasLicense={activeProvider.has_business_license}
                    serviceTitle={service.title}
                    currentUserId={currentUser?.id || ''} 
                    onClose={() => setShowChat(false)} 
                />
            </div>
        );
    }

    if (showReviewForm && reviewBookingId) {
        return <div className="fixed inset-0 z-[100] bg-black"><MobileReviewForm bookingId={reviewBookingId} serviceName={service.title} onClose={() => { setShowReviewForm(false); setReviewBookingId(null); }} /></div>;
    }

    return (
        <div className="bg-background-light dark:bg-[#121212] text-slate-900 dark:text-white antialiased font-sans min-h-screen">
            {/* Hero Image Header with Floating Icons */}
            <div className="relative w-full h-[45vh]">
                {/* Swipeable photos (scroll-snap) with dots, "2/6" counter and tap-to-fullscreen */}
                <PhotoCarousel photos={photos} title={service.title} className="h-full w-full" counterClassName="bottom-10" dotsClassName="bottom-10" />
                <div className="pointer-events-none absolute inset-0">
                    {/* Floating Top Bar */}
                    <div className="absolute top-0 left-0 right-0 p-4 pt-12 flex items-center justify-between z-10">
                        <Link href="/" className="pointer-events-auto bg-black/40 backdrop-blur-md size-12 rounded-full flex items-center justify-center text-white border border-white/10">
                            <ChevronLeft className="w-6 h-6 ml-[-2px]" />
                        </Link>
                        <div className="pointer-events-auto flex gap-2">
                            <button onClick={handleShare} className="bg-black/40 backdrop-blur-md size-12 rounded-full flex items-center justify-center text-white border border-white/10 hover:bg-black/60 transition-colors">
                                <Share className="w-5 h-5" />
                            </button>
                            <button onClick={() => void toggleSaved()} disabled={saveBusy} aria-label={isSaved ? 'Remove from saved' : 'Save service'} aria-pressed={isSaved} className="bg-black/40 backdrop-blur-md size-12 rounded-full flex items-center justify-center border border-white/10 hover:bg-black/60 transition-colors">
                                <Heart className={`w-5 h-5 transition-colors ${isSaved ? 'text-red-500 fill-red-500' : 'text-[#f5c619]'}`} />
                            </button>
                        </div>
                    </div>
                    {/* Bottom Gradient Overlay */}
                    <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-[#f8f8f5] dark:from-[#121212] to-transparent"></div>
                </div>
            </div>

            {/* Main Content — extra bottom padding so content clears sticky bar + nav */}
            <main className="relative -mt-6 bg-[#f8f8f5] dark:bg-[#121212] rounded-t-2xl px-4 pb-36">
                {/* Header Info */}
                <div className="pt-6">
                    <h1 className="text-3xl font-bold leading-tight tracking-tight text-slate-900 dark:text-white">
                        {service.title}
                    </h1>
                    <div className="flex flex-col items-start gap-2 mt-3">
                        <div className="flex items-center gap-1 text-[#f5c619]">
                            <MapPin className="w-5 h-5" />
                            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                                {service.location || 'Location not specified'}
                            </span>
                        </div>
                        {service.landmark && (
                            <p className="ml-6 -mt-1 text-sm text-slate-500 dark:text-slate-400">{service.landmark}</p>
                        )}
                        <div className="flex items-center gap-1">
                            <Star className="w-5 h-5 text-[#f5c619] fill-[#f5c619]" />
                            <span className="text-sm font-bold text-slate-900 dark:text-white">
                                {averageRating.toFixed(1)} <span className="text-slate-500 font-normal">({reviewCount} reviews)</span>
                            </span>
                        </div>
                    </div>
                </div>

                {/* Provider Info & Direct Chat Trigger */}
                <div className="mt-8 flex items-center justify-between p-4 bg-white/5 border border-white/10 rounded-2xl">
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-[#1A1C2E] border-2 border-[#f5c619]/20 flex items-center justify-center text-[#f5c619] font-bold bg-cover bg-center"
                            style={activeProvider.avatar_url ? { backgroundImage: `url("${activeProvider.avatar_url}")` } : {}}>
                            {!activeProvider.avatar_url && (providerDisplayName[0]?.toUpperCase() || 'P')}
                        </div>
                        <div>
                            <p className="font-bold text-lg">{providerDisplayName}</p>
                            {activeProvider.business_name && <p className="text-xs text-slate-400">{activeProvider.business_name}</p>}
                            <TrustBadges isVerified={activeProvider.is_verified} hasLicense={activeProvider.has_business_license} className="mt-1" />
                        </div>
                    </div>
                    {service?.user_id && !isOwnListing && <button onClick={() => setShowChat(true)} className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 border border-white/20 hover:bg-white/20 transition-colors">
                        <MessageSquare className="w-4 h-4 text-[#f5c619]" />
                        <span className="text-sm font-bold">Message</span>
                    </button>}
                </div>

                {/* Amenities Grid */}
                {service.amenities?.length > 0 && (
                    <div className="mt-8">
                        <h3 className="text-lg font-bold mb-4">Amenities</h3>
                        <div className="grid grid-cols-4 gap-3">
                            {service.amenities.map((amenity: string) => {
                                const iconMap: Record<string, React.ReactNode> = {
                                    'Wi-Fi': <Wifi className="w-6 h-6 text-[#f5c619]" />,
                                    'Swimming Pool': <Waves className="w-6 h-6 text-[#f5c619]" />,
                                    '24/7 Security': <Shield className="w-6 h-6 text-[#f5c619]" />,
                                    'Gym': <Dumbbell className="w-6 h-6 text-[#f5c619]" />,
                                    'Parking': <Car className="w-6 h-6 text-[#f5c619]" />,
                                    'Air Conditioning': <Snowflake className="w-6 h-6 text-[#f5c619]" />,
                                    'Workspace': <Laptop className="w-6 h-6 text-[#f5c619]" />,
                                    'Restaurant': <UtensilsCrossed className="w-6 h-6 text-[#f5c619]" />,
                                    'Airport Transfer': <Plane className="w-6 h-6 text-[#f5c619]" />,
                                };
                                const icon = iconMap[amenity] || <CheckCircle2 className="w-6 h-6 text-[#f5c619]" />;
                                const shortLabel = amenity === 'Swimming Pool' ? 'Pool' : amenity === '24/7 Security' ? 'Security' : amenity === 'Air Conditioning' ? 'A/C' : amenity === 'Airport Transfer' ? 'Transfer' : amenity;
                                return (
                                    <div key={amenity} className="flex flex-col items-center gap-2">
                                        <div className="size-14 rounded-full bg-slate-100 dark:bg-[#f5c619]/10 flex items-center justify-center border border-slate-200 dark:border-[#f5c619]/20">
                                            {icon}
                                        </div>
                                        <span className="text-[12px] font-medium text-slate-500 dark:text-slate-400 text-center leading-tight">{shortLabel}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div className="mt-8">
                    <ServiceBookingInfo service={service} tone="dark" />
                </div>

                {/* Description */}
                <div className="mt-8">
                    <h3 className="text-lg font-bold mb-3">About this service</h3>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed text-base whitespace-pre-line">
                        {service.description}
                    </p>
                </div>

                {/* Reviews Summary Section */}
                <div className="mt-8 mb-4">
                    <div className="flex items-center justify-between mb-4">
                        <h3 className="text-lg font-bold">Reviews</h3>
                        {reviewBookingId && (
                            <button onClick={() => setShowReviewForm(true)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f5c619]/10 text-[#f5c619] border border-[#f5c619]/20 hover:bg-[#f5c619]/20 transition-colors">
                                <Edit2 className="w-4 h-4" />
                                <span className="text-sm font-bold">Write a Review</span>
                            </button>
                        )}
                    </div>
                    {reviews?.length > 0 ? (
                        <div className="space-y-4">
                            {reviews.slice(0, 3).map((r, i) => (
                                <div key={i} className="p-4 rounded-xl bg-white/5 border border-white/10">
                                    <div className="flex items-center gap-2 mb-2">
                                        <div className="flex text-[#f5c619]">
                                            {[...Array(5)].map((_, j) => <Star key={j} className={`w-3.5 h-3.5 ${j < (r.rating || 5) ? 'fill-[#f5c619]' : 'text-slate-600'}`} />)}
                                        </div>
                                        <span className="text-xs text-slate-500 ml-2">{new Date(r.created_at || Date.now()).toLocaleDateString()}</span>
                                    </div>
                                    <p className="text-sm text-slate-300">{r.comment || 'Great experience!'}</p>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="text-slate-400 text-sm italic">No reviews yet. Be the first!</p>
                    )}
                </div>
            </main>

            {/* Sticky Bottom Action Bar — compact to fit above mobile nav */}
            <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] left-0 right-0 z-50 bg-[#0B0C15]/95 backdrop-blur-xl border-t border-white/10 px-5 py-3 flex items-center justify-between gap-4">
                <div className="flex flex-col min-w-0">
                    <span className="text-[10px] font-medium text-slate-500 uppercase tracking-wider leading-none">Price</span>
                    <span className="mt-0.5 text-lg font-bold leading-none text-[#f5c619]">{formatPrice(service.price, service.pricing_unit)}</span>
                </div>
                {isOwnListing ? (
                    <OwnListingNotice compact className="shrink-0" />
                ) : (
                    <Link
                        href={'/book/' + service?.id}
                        className="bg-[#f5c619] flex min-h-[44px] items-center justify-center whitespace-nowrap text-[#121212] px-7 py-2.5 rounded-full font-bold text-sm shadow-[0_0_12px_rgba(245,198,25,0.25)] hover:scale-[1.02] active:scale-95 transition-all shrink-0"
                    >
                        Book & Pay
                    </Link>
                )}
            </div>
        </div>
    );
}
