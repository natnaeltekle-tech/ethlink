import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import dynamic from "next/dynamic";
import { Geist } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { BottomNav } from "@/components/BottomNav";
import { AppModeProvider } from "@/context/AppModeContext";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { AuthGate } from "@/components/auth/auth-gate";
import { AppInitializer } from "@/components/app-initializer";
import { PresenceTracker } from "@/components/presence-tracker";
import { ClientErrorBoundary } from "@/components/ClientErrorBoundary";
import { CapacitorBackButton } from "@/components/capacitor-back-button";
import { NativeOAuthListener } from "@/components/native-oauth-listener";
import { PushNotificationsManager } from "@/components/push-notifications";
import { OfflineBanner } from "@/components/offline-banner";
import { SWCleaner } from "@/components/sw-cleaner";
import { AppUpdateWatcher } from "@/components/app-update-watcher";

// P3: Lazy-load the AI chat widget — saves ~65KB on initial page load
const FloatingChat = dynamic(
  () =>
    import("@/components/floating-chat").then((m) => ({
      default: m.FloatingChat,
    })),
  {
    loading: () => null,
  }
);

import "./globals.css";

const defaultUrl = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(defaultUrl),
  title: "Eth-Links",
  description: "Premium service booking platform for Ethiopia",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Eth-Links",
  },
};

export const viewport: Viewport = {
  themeColor: "#F5C518",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  // Lets env(safe-area-inset-*) report real values in the Android WebView
  viewportFit: "cover",
};

const geistSans = Geist({
  variable: "--font-geist-sans",
  display: "swap",
  subsets: ["latin"],
});

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className="dark"
      style={{ backgroundColor: "#0B0C15" }}
    >
      <head />
      <body
        className={`${geistSans.className} bg-background text-foreground antialiased pb-16 md:pb-0 overflow-x-hidden`}
        style={{
          backgroundColor: "#0B0C15",
          minHeight: "100vh",
          // Push the beta banner / headers below the status bar (0 on desktop)
          paddingTop: "env(safe-area-inset-top)",
        }}
      >
        {/* Opaque strip behind the status bar so scrolled content and sticky
            headers never render under the clock/notification icons */}
        <div
          aria-hidden
          className="pointer-events-none fixed inset-x-0 top-0 z-[300]"
          style={{ height: "env(safe-area-inset-top)", backgroundColor: "#0B0C15" }}
        />
        <SWCleaner />
        <AppUpdateWatcher />
        <ClientErrorBoundary>
          <ThemeProvider
            attribute="class"
            defaultTheme="dark"
            enableSystem={false}
            disableTransitionOnChange
          >
            <AppModeProvider>
            <CapacitorBackButton />
            <NativeOAuthListener />
            <PushNotificationsManager />
            <AppInitializer>
              <AuthGate>
                <PresenceTracker />
                <OfflineBanner />
                <div className="flex flex-col min-h-screen">{children}</div>
                <ErrorBoundary name="Bottom Navigation">
                  <Suspense fallback={null}>
                    <BottomNav />
                  </Suspense>
                </ErrorBoundary>

                <ErrorBoundary name="AI Chat">
                  <FloatingChat />
                </ErrorBoundary>
                <Toaster />
              </AuthGate>
            </AppInitializer>
            </AppModeProvider>
          </ThemeProvider>
        </ClientErrorBoundary>
      </body>
    </html>
  );
}
