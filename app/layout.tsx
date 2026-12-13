import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "bootstrap-icons/font/bootstrap-icons.css";
import "../styles/bootstrap.scss";
import "./globals.css";
import ScrollFX from "@/components/ScrollFX";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });

export const metadata: Metadata = {
  title: "GapLens: turn a vague request into a verified brief",
  description:
    "Paste a client request. GapLens separates what was confirmed from what is unclear or missing, quotes the client's words, and drafts an editable brief, checklist and client questions.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#090b12", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-bs-theme="dark" className={sans.variable}>
      <body className="min-h-screen font-sans antialiased">
        <noscript>
          <style>{"[data-reveal]{opacity:1!important;transform:none!important;filter:none!important}"}</style>
        </noscript>
        <ScrollFX />
        {children}
      </body>
    </html>
  );
}
