import type { Metadata } from "next";
import { Inter, Instrument_Serif, Noto_Sans_KR, Noto_Serif_KR } from "next/font/google";
import { Nav } from "@/components/Nav";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", variable: "--font-display", display: "swap" });
const sansKr = Noto_Sans_KR({ weight: ["400", "500", "600", "700"], variable: "--font-ui-ko", display: "swap", preload: false });
const serifKr = Noto_Serif_KR({ weight: ["500"], variable: "--font-display-ko", display: "swap", preload: false });

export const metadata: Metadata = {
  title: { default: "Slide Harness: 개발 문서를 디자인된 슬라이드로", template: "%s · Slide Harness" },
  description:
    "코딩 AI가 쓴 마크다운을 올리면 GPT가 쉬운 완결 문장으로 다시 쓰고, Gemini가 슬라이드를 디자인하고 그림을 그립니다. 모든 레이어를 편집한 뒤 파워포인트나 구글 슬라이드로 내보내세요.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={`${inter.variable} ${serif.variable} ${sansKr.variable} ${serifKr.variable}`}>
      <body>
        <Nav />
        {children}
      </body>
    </html>
  );
}
