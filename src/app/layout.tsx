import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/lib/theme";
import { AuthHydrator } from "@/components/portal/RoleGuard";
import { OAuthSessionBridge } from "@/components/portal/OAuthSessionBridge";
import { GoogleAnalytics } from "@/components/portal/GoogleAnalytics";
import { SiteTracker } from "@/components/site/SiteTracker";
import { SoftwareFeedbackPopup } from "@/components/portal/SoftwareFeedbackPopup";
import { FirstLoginOnboarding } from "@/components/portal/FirstLoginOnboarding";
import { IsmarqAssistant } from "@/components/support/IsmarqAssistant";
import { OG_IMAGE, organizationJsonLd } from "@/lib/seo";
import { SITE_NAME, absoluteUrl } from "@/lib/site";

// JobBox template typography — Plus Jakarta Sans, self-hosted so builds never
// depend on fetching Google Fonts.
const jakartaSans = localFont({
  variable: "--font-geist-sans",
  src: [
    { path: "./fonts/pjs-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/pjs-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/pjs-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/pjs-700.woff2", weight: "700", style: "normal" },
    { path: "./fonts/pjs-800.woff2", weight: "800", style: "normal" },
  ],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#05264e",
};

// Google Search Console ownership tag (optional): set NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION to the code from the HTML-tag method.
const googleSiteVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim();

export const metadata: Metadata = {
  metadataBase: new URL(absoluteUrl("/")),
  title: {
    default: `${SITE_NAME} – AI-Powered Job Portal for Jobs in India`,
    template: `%s · ${SITE_NAME}`,
  },
  description: "Search and apply to jobs across India with AI-powered matching, an ATS-friendly resume builder, AI mock interviews and skill gap analysis.",
  keywords: ["3 Boxes Jobs", "jobs in India", "AI job portal", "job search India", "smart resume builder", "AI mock interview", "recruitment platform", "post a job"],
  authors: [{ name: "3 Boxes Jobs Team" }],
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "3 Boxes Jobs",
  },
  robots: {
    index: true,
    follow: true,
    "max-image-preview": "large",
    "max-snippet": -1,
    "max-video-preview": -1,
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_IN",
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: SITE_NAME }],
  },
  twitter: {
    card: "summary_large_image",
    images: [OG_IMAGE],
  },
  ...(googleSiteVerification ? { verification: { google: googleSiteVerification } } : {}),
};

const structuredData = organizationJsonLd();

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="msapplication-TileColor" content="#05264e" />
        <meta name="msapplication-tap-highlight" content="no" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
      </head>
      <body
        className={`${jakartaSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        <ThemeProvider>
          <AuthHydrator />
          <OAuthSessionBridge />
          {children}
          <GoogleAnalytics />
          <SiteTracker />
          <FirstLoginOnboarding />
          <SoftwareFeedbackPopup />
          <IsmarqAssistant />
          <Toaster position="top-right" richColors />
        </ThemeProvider>
        {/* Service Worker Registration */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js').then(function(registration) {
                    console.log('SW registered:', registration.scope);
                  }).catch(function(err) {
                    console.log('SW registration failed:', err);
                  });
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
