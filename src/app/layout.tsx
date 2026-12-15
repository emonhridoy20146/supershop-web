import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Geist, Geist_Mono, Noto_Sans_Bengali } from "next/font/google";
import { BRAND_NAME } from "@supershop/shared";
import { Providers } from "./providers";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Only for the taka sign (৳): the browser fetches it the first time an amount is shown (D-278).
const taka = Noto_Sans_Bengali({
  variable: "--font-taka",
  subsets: ["bengali"],
  preload: false,
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: { default: BRAND_NAME, template: `%s · ${BRAND_NAME}` },
  description: "Super shop management: back office, POS, stock, credit and accounts",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // The per-request nonce from src/proxy.ts; Next.js adds it to its own scripts by itself.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="en"
      data-theme="light"
      className={`${geistSans.variable} ${geistMono.variable} ${taka.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* eslint-disable-next-line @next/next/no-sync-scripts -- must run before first paint to avoid a theme flash; a tiny same-origin file, no inline script (06-security §5) */}
        <script src="/theme-init.js" nonce={nonce} />
      </head>
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
