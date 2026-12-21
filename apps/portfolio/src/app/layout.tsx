import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "./globals.css";
import "./portfolio.css";

const preferences = readFileSync(join(process.cwd(), "../../packages/site-dock/preferences.js"), "utf8");

export const metadata: Metadata = {
  metadataBase: new URL("https://youngwon.me"),
  title: {
    default: "Youngwon Kim",
    template: "%s | Youngwon Kim",
  },
  description:
    "Kotlin/Spring backend engineer building payment and learning services, with project cases on data migration, recommendation systems, and operational reliability.",
  icons: {
    icon: [
      { url: "/assets/brand/flight/light-small.svg", type: "image/svg+xml", sizes: "any", media: "(prefers-color-scheme: light)" },
      { url: "/assets/brand/flight/dark-small.svg", type: "image/svg+xml", sizes: "any", media: "(prefers-color-scheme: dark)" },
    ],
    apple: { url: "/assets/brand/flight/light-app-180.png", sizes: "180x180", type: "image/png" },
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      suppressHydrationWarning
    >
      <head><script dangerouslySetInnerHTML={{ __html: preferences }} /></head>
      <body>{children}</body>
    </html>
  );
}
