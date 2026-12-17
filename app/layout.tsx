import type { Metadata } from "next";
import { Inter, Instrument_Serif } from "next/font/google";
import { Nav } from "@/components/Nav";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", variable: "--font-display", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Slide Harness: developer docs to designed slides", template: "%s · Slide Harness" },
  description:
    "Upload the markdown your coding assistant wrote. GPT rewrites it into clear sentences, Gemini designs and illustrates the slides, and you edit every layer before exporting to PowerPoint or Google Slides.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${serif.variable}`}>
      <body>
        <Nav />
        {children}
      </body>
    </html>
  );
}
