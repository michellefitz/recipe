import type { Metadata, Viewport } from "next";
import { Fraunces, Schibsted_Grotesk } from "next/font/google";
import ServiceWorker from "@/components/ServiceWorker";
import "./globals.css";

/* The quiet workhorse: UI labels, buttons, captions, letterspaced caps. */
const grotesk = Schibsted_Grotesk({
  subsets: ["latin"],
  variable: "--font-schibsted",
  display: "swap",
});

/*
 * One serif for everything with a voice — the masthead, recipe names, notes.
 * The optical-size axis means a 40px title and a 15px note come out of the
 * same file with the stroke weight each one wants.
 */
const serif = Fraunces({
  subsets: ["latin"],
  style: ["normal", "italic"],
  // No `weight` — that loads the variable font, which is what makes the
  // optical-size axis (and SOFT/WONK below) available at all.
  axes: ["SOFT", "WONK"],
  variable: "--font-fraunces",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Recipe book",
  description: "The recipes you've cooked and would cook again, and where each one came from.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Recipe book",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#f8f6f0",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IE" className={`${grotesk.variable} ${serif.variable}`}>
      <body>
        <ServiceWorker />
        {children}
      </body>
    </html>
  );
}
