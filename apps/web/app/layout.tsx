import { tokens } from "@cascade/ui-tokens";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { preload } from "react-dom";
import "@cascade/ui-tokens/css/tokens.css";
import "./globals.css";
import { Pwa } from "@/components/pwa";
import { LOCK_SCRIPT } from "@/lib/client/lock";
import { OPENING_SCRIPT, WAITING_SCRIPT } from "@/lib/client/opening";
import { UPRIGHT_SCRIPT } from "@/lib/client/upright";
import { THEME_SCRIPT } from "@/lib/client/theme";
import { DEMO_SCRIPT } from "@/lib/demo/door";

export const metadata: Metadata = {
  title: "Cascade",
  description: "Good things to read and hear, all on your phone before you go underground.",
  manifest: "/demo/app.webmanifest",
  robots: { index: false, follow: false },
  icons: {
    // (Made by scripts/make-icons.mjs. A tab is light or dark as the device is.)
    icon: (["day", "night"] as const).map((name) => ({
      url: `/demo/icons/boat-tab-${name}.png`,
      sizes: "64x64",
      type: "image/png",
      media: `(prefers-color-scheme: ${name === "day" ? "light" : "dark"})`,
    })),
    apple: [{ url: "/demo/icons/boat-180.png", sizes: "180x180" }],
  },
  // Written out, and not as `appleWebApp`: that adds a style for the status bar, and with any of them
  // iOS lays a blur over the top of the page. With none it paints the bar in the page's own colour.
  // (And no picture for the launch: iOS keeps the one of the light in which the app was added, for good,
  // and by night would start with a bright one.)
  other: { "mobile-web-app-capable": "yes", "apple-mobile-web-app-title": "Cascade" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: tokens.color.ground.day },
    { media: "(prefers-color-scheme: dark)", color: tokens.color.ground.night },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  for (const face of ["caprasimo", "newsreader"])
    preload(`/demo/fonts/${face}.woff2`, {
      as: "font",
      type: "font/woff2",
      crossOrigin: "anonymous",
    });
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Before anything can be painted, which is why it is up here: whether this tab is the demo's; the owner's day or
            night, if it is not the system's; and whether this device is locked. First of all, what stops the keys of a phone
            on its side: of two that listen on the window, the first to ask hears a key first. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `${UPRIGHT_SCRIPT};${DEMO_SCRIPT};${THEME_SCRIPT};${LOCK_SCRIPT}`,
          }}
        />
      </head>
      <body>
        {children}
        <script dangerouslySetInnerHTML={{ __html: `${OPENING_SCRIPT};${WAITING_SCRIPT}` }} />
        <Pwa />
      </body>
    </html>
  );
}
