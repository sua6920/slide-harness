import type { Metadata } from "next";
import { SettingsForm } from "@/components/SettingsForm";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <main className="container narrow page">
      <p className="eyebrow">Settings</p>
      <h1>Keys and models</h1>
      <p className="lead">Connect your own OpenAI and Gemini accounts. Without keys you can still build a local draft and edit it by hand.</p>
      <SettingsForm />
    </main>
  );
}
