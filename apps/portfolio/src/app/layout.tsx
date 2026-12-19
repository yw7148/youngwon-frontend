import type { Metadata } from "next";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";
import "./portfolio.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://youngwon.me"),
  title: {
    default: "Youngwon Kim",
    template: "%s | Youngwon Kim",
  },
  description:
    "Kotlin/Spring backend engineer building payment and learning services, with project cases on data migration, recommendation systems, and operational reliability.",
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
      <body><ThemeProvider attribute="class" defaultTheme="light">{children}</ThemeProvider></body>
    </html>
  );
}
