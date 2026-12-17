import type { Metadata } from "next";
import { Studio } from "@/components/studio/Studio";

export const metadata: Metadata = { title: "스튜디오" };

export default function StudioPage() {
  return (
    <main className="studio-main">
      <Studio />
    </main>
  );
}
