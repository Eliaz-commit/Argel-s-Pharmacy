import type { Metadata, Viewport } from "next";
import { Figtree, Inter } from "next/font/google";
import "./globals.css";
// latin-ext carries the peso sign (₱). The fonts are downloaded once at build time and served locally.
const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter" });
const figtree = Figtree({ subsets: ["latin", "latin-ext"], variable: "--font-figtree" });
export const metadata: Metadata = { title: { default: "Pharmacy POS", template: "%s · Pharmacy POS" } };
export const viewport: Viewport = { themeColor: "#0f6cbd" };
export default function RootLayout({ children }: Readonly<{
    children: React.ReactNode;
}>) {
    return (<html lang="en" className={`${inter.variable} ${figtree.variable}`}>
      <body className="min-h-dvh font-sans antialiased">{children}</body>
    </html>);
}
