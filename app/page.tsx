import HomeSplitter from '@/components/HomeSplitter'
import DesktopHome from '@/components/desktop/DesktopHome'
import { getFilteredServices } from '@/lib/actions'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  openGraph: { type: 'website', siteName: 'Eth-Links', url: '/' },
}

export default async function Index() {
  // Fetch data from Supabase
  const services = await getFilteredServices('', '')

  return (
    <HomeSplitter 
      services={services || []} 
      desktopHome={<DesktopHome services={services || []} />} 
    />
  )
}