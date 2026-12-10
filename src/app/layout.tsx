import type { Metadata, Viewport } from "next";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import { Toast } from "@/components/toast";
import { MotionRoot } from "@/components/motion-root";
import { siteUrl } from "@/lib/site-url";
import { SITE_INTRO } from "@/lib/config";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: "Shop and Bite · Your Cravings. Our Mission.",
    template: "%s · Shop and Bite",
  },
  description: SITE_INTRO,
  openGraph: { description: SITE_INTRO },
};

export const viewport: Viewport = {
  themeColor: "#F7A8C9",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body className="min-h-dvh">
        <StoreProvider>
          {children}
          <Toast />
          <MotionRoot />
        </StoreProvider>
      </body>
    </html>
  );
}
