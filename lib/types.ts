// Core data model. Slides live on a fixed 1280 x 720 canvas (16:9);
// the PPTX exporter converts these units to inches (96 units = 1 inch).
export const SLIDE_W = 1280;
export const SLIDE_H = 720;

/** One chunk of the uploaded markdown, split at headings. */
export interface Section {
  id: string;
  heading: string;
  level: number;
  /** Heading path, e.g. ["Architecture", "Auth flow"]. */
  path: string[];
  body: string;
  include: boolean;
}

export type ContentType =
  | "title"
  | "concept"
  | "process"
  | "comparison"
  | "architecture"
  | "metric"
  | "summary";

/** What GPT (the editor) returns for one section. */
export interface SlideContent {
  sectionId: string;
  title: string;
  /** One complete sentence: the single takeaway of the slide. */
  headline: string;
  /** Two to four complete supporting sentences. */
  points: string[];
  /** Plain-language definitions for any technical term used on the slide. */
  glossary: { term: string; plain: string }[];
  /** The original markdown sentence(s) each point came from. */
  sources: string[];
  contentType: ContentType;
  speakerNotes: string;
  /** A concrete scene with no text in it, for the illustrator. */
  visualIdea: string;
}

export type LayoutKind =
  | "cover"
  | "split-left"
  | "split-right"
  | "full-bleed"
  | "cards"
  | "steps"
  | "statement"
  | "closing";

export interface Theme {
  name: string;
  background: string;
  surface: string;
  primary: string;
  accent: string;
  text: string;
  muted: string;
  headingFont: string;
  bodyFont: string;
  /** Art direction appended to every image prompt so the deck looks like one piece. */
  imageStyle: string;
}

interface ElBase {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  hidden?: boolean;
  locked?: boolean;
  opacity?: number;
}

export type TextRole = "title" | "headline" | "body" | "caption" | "kicker";

export interface TextEl extends ElBase {
  kind: "text";
  role: TextRole;
  text: string;
  fontSize: number;
  fontFamily: string;
  color: string;
  bold: boolean;
  italic?: boolean;
  align: "left" | "center" | "right";
  valign: "top" | "middle" | "bottom";
  bullets: boolean;
  lineHeight: number;
  /** Optional box fill behind the text (empty = transparent). */
  fill?: string;
}

export interface ImageVersion {
  assetId: string;
  prompt: string;
  at: number;
}

export interface ImageEl extends ElBase {
  kind: "image";
  role: "background" | "illustration" | "object";
  assetId: string;
  fit: "cover" | "contain";
  /** Every Gemini generation or edit of this object, newest last. */
  history: ImageVersion[];
  prompt: string;
}

export interface ShapeEl extends ElBase {
  kind: "shape";
  shape: "rect" | "roundRect" | "ellipse";
  fill: string;
  radius?: number;
}

export type El = TextEl | ImageEl | ShapeEl;

export interface Slide {
  id: string;
  sectionId?: string;
  layout: LayoutKind;
  background: string;
  /** Bottom-to-top paint order. */
  elements: El[];
  notes: string;
  content?: SlideContent;
  visualPrompt?: string;
}

export interface Asset {
  id: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface Deck {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  theme: Theme;
  slides: Slide[];
  assets: Record<string, Asset>;
  source: { fileName: string; markdown: string };
  /** How the deck was produced: AI pipeline or local draft. */
  mode: "ai" | "draft";
}

export function uid(prefix = "id"): string {
  const rnd =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${rnd}`;
}
