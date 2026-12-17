import type { Metadata } from "next";
import { SettingsForm } from "@/components/SettingsForm";

export const metadata: Metadata = { title: "설정" };

export default function SettingsPage() {
  return (
    <main className="container narrow page">
      <p className="eyebrow">설정</p>
      <h1>API 키와 모델</h1>
      <p className="lead">내 OpenAI와 Gemini 계정을 연결하세요. 키가 없어도 로컬 초안을 만들어 직접 편집할 수 있습니다.</p>
      <SettingsForm />
    </main>
  );
}
