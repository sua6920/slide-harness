// The harness: runs each model in the role it is best at, checks the output
// with local rules between steps, and falls back to a safe result when a
// step fails, so one bad call never loses the whole deck.
import { generateSlideImage } from "./ai/actions";
import { geminiJSON } from "./ai/gemini";
import { AIError, mapLimit } from "./ai/http";
import { openaiJSON } from "./ai/openai";
import { deckSchema, deckUser, designerPrompt, designSchema, editorSystem, editorUser, repairSchema, repairUser, sectionSchema, CONTENT_TYPES } from "./ai/prompts";
import { Measure } from "./fit";
import { draftContent } from "./heuristic";
import { buildSlide, defaultLayout, LAYOUTS } from "./layouts";
import { lintSentence, hasBlockingIssues } from "./lint";
import { documentTitle } from "./markdown";
import { Settings } from "./settings";
import { needsKorean, PRESET_THEMES, sanitizeTheme } from "./themes";
import { Asset, ContentType, Deck, LayoutKind, Section, SlideContent, Theme, uid } from "./types";

export type StepStatus = "pending" | "running" | "done" | "warn" | "error" | "skipped";
export type StepRole = "local" | "gpt" | "gemini";

export interface Step {
  id: "split" | "edit" | "gate" | "frame" | "design" | "layout" | "illustrate";
  role: StepRole;
  label: string;
  status: StepStatus;
  detail?: string;
  warnings?: string[];
}

export interface PipelineInput {
  sections: Section[];
  markdown: string;
  fileName: string;
  settings: Settings;
  styleHint?: string;
  measure?: Measure;
  signal?: AbortSignal;
  onUpdate: (steps: Step[]) => void;
  /** "ai" uses the models; "draft" builds the deck with local rules only. */
  mode: "ai" | "draft";
  /** Called once the theme is known, before text is measured (loads web fonts). */
  prepareFonts?: (theme: Theme) => Promise<void>;
}

export function resolveLanguage(s: Settings, markdown: string): "en" | "ko" {
  if (s.language !== "auto") return s.language;
  const hangul = (markdown.match(/[가-힣]/g) ?? []).length;
  const latin = (markdown.match(/[A-Za-z]/g) ?? []).length;
  return hangul * 2.5 > latin * 0.4 && hangul > 40 ? "ko" : "en";
}

function errText(e: unknown): string {
  if (e instanceof AIError) return `${e.message}${e.hint ? ` ${e.hint}` : ""}`;
  return (e as Error)?.message ?? String(e);
}

function isAbort(e: unknown): boolean {
  return (e as Error)?.name === "AbortError";
}

/** Validates and normalizes the editor's JSON so later steps can trust it. */
export function normalizeContent(raw: Partial<SlideContent>, section: Section): SlideContent {
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const fallback = draftContent(section);
  const points = Array.isArray(raw.points) ? raw.points.map(str).filter(Boolean).slice(0, 4) : [];
  return {
    sectionId: section.id,
    title: str(raw.title) || section.heading,
    headline: str(raw.headline) || fallback.headline,
    points: points.length ? points : fallback.points,
    glossary: Array.isArray(raw.glossary)
      ? raw.glossary.filter((g) => g && str(g.term) && str(g.plain)).map((g) => ({ term: str(g.term), plain: str(g.plain) })).slice(0, 4)
      : [],
    sources: Array.isArray(raw.sources) ? raw.sources.map(str).filter(Boolean) : [],
    contentType: (CONTENT_TYPES as readonly string[]).includes(raw.contentType as string) ? (raw.contentType as ContentType) : fallback.contentType,
    speakerNotes: str(raw.speakerNotes) || fallback.speakerNotes,
    visualIdea: str(raw.visualIdea) || fallback.visualIdea,
  };
}

/** Ensures the designer's layout fits the content it has to hold. */
export function repairLayout(layout: string | undefined, c: SlideContent, index: number, total: number): LayoutKind {
  const valid = LAYOUTS.some((l) => l.kind === layout) ? (layout as LayoutKind) : defaultLayout(c, index, total);
  if (index === 0) return "cover";
  if (index === total - 1 && total > 2) return "closing";
  if ((valid === "cards" || valid === "steps") && (c.points.length < 2 || c.points.length > 4)) return index % 2 ? "split-right" : "split-left";
  if (valid === "cover" || valid === "closing") return index % 2 ? "split-right" : "split-left";
  return valid;
}

export async function runPipeline(p: PipelineInput): Promise<Deck> {
  const s = p.settings;
  const lang = resolveLanguage(s, p.markdown);
  const korean = lang === "ko" || needsKorean(p.markdown);
  const useGPT = p.mode === "ai" && !!s.openaiKey;
  const useGemini = p.mode === "ai" && !!s.geminiKey;
  const docTitle = documentTitle(p.markdown, p.fileName.replace(/\.(md|markdown|txt)$/i, ""));
  const sections = p.sections.filter((x) => x.include);
  if (!sections.length) throw new Error("Select at least one section.");

  const steps: Step[] = [
    { id: "split", role: "local", label: "Split the markdown into sections", status: "done", detail: `${sections.length} sections selected` },
    { id: "edit", role: useGPT ? "gpt" : "local", label: useGPT ? "GPT picks and rewrites the key sentences" : "Pick key sentences with local rules", status: "pending" },
    { id: "gate", role: useGPT ? "gpt" : "local", label: "Readability check and repair", status: "pending" },
    { id: "frame", role: useGPT ? "gpt" : "local", label: "Write the cover and closing slides", status: "pending" },
    { id: "design", role: useGemini ? "gemini" : "local", label: useGemini ? "Gemini designs the theme and layouts" : "Apply a preset theme and layouts", status: "pending" },
    { id: "illustrate", role: "gemini", label: "Gemini paints the slide images", status: useGemini && s.generateImages ? "pending" : "skipped" },
    { id: "layout", role: "local", label: "Place text into layouts and fit it", status: "pending" },
  ];
  const emit = () => p.onUpdate(steps.map((x) => ({ ...x, warnings: x.warnings ? [...x.warnings] : undefined })));
  const set = (id: Step["id"], patch: Partial<Step>) => {
    const st = steps.find((x) => x.id === id)!;
    Object.assign(st, patch);
    emit();
  };
  const warn = (id: Step["id"], msg: string) => {
    const st = steps.find((x) => x.id === id)!;
    st.warnings = [...(st.warnings ?? []), msg];
    emit();
  };
  emit();

  // 1. Editor: one call per section, in parallel with a cap.
  set("edit", { status: "running", detail: `0 / ${sections.length}` });
  let done = 0;
  const contents = await mapLimit(sections, 4, async (sec) => {
    let c: SlideContent;
    if (useGPT) {
      try {
        const raw = await openaiJSON<Partial<SlideContent>>({
          key: s.openaiKey, model: s.openaiModel, effort: s.openaiEffort,
          system: editorSystem(s.audience, lang), user: editorUser(sec, docTitle),
          schemaName: "slide_content", schema: sectionSchema, signal: p.signal,
        });
        c = normalizeContent(raw, sec);
      } catch (e) {
        if (isAbort(e)) throw e;
        if (e instanceof AIError && (e.status === 401 || e.status === 403)) throw e;
        warn("edit", `"${sec.heading}": ${errText(e)} Used local rules for this section.`);
        c = draftContent(sec);
      }
    } else c = draftContent(sec);
    done++;
    set("edit", { detail: `${done} / ${sections.length}` });
    return c;
  });
  set("edit", { status: steps.find((x) => x.id === "edit")!.warnings ? "warn" : "done" });

  // 2. Readability gate: lint every sentence; send failing ones back to GPT once.
  set("gate", { status: "running" });
  let fixed = 0;
  let remaining = 0;
  await mapLimit(contents, 4, async (c) => {
    const terms = c.glossary.map((g) => g.term);
    const lines = [c.headline, ...c.points];
    const bad = lines.map((t, i) => ({ t, i, r: lintSentence(t, terms) })).filter((x) => hasBlockingIssues(x.r));
    if (!bad.length) return;
    if (!useGPT) {
      remaining += bad.length;
      return;
    }
    try {
      const r = await openaiJSON<{ sentences: string[] }>({
        key: s.openaiKey, model: s.openaiModel, effort: s.openaiEffort, system: editorSystem(s.audience, lang),
        user: repairUser(bad.map((b) => ({ text: b.t, problems: b.r.issues.map((x) => x.message) })), `${c.title}: ${c.headline}`),
        schemaName: "repair", schema: repairSchema, signal: p.signal,
      });
      bad.forEach((b, k) => {
        const next = r.sentences[k]?.trim();
        if (!next) return;
        if (b.i === 0) c.headline = next;
        else c.points[b.i - 1] = next;
        if (hasBlockingIssues(lintSentence(next, terms))) remaining++;
        else fixed++;
      });
    } catch (e) {
      if (isAbort(e)) throw e;
      remaining += bad.length;
      warn("gate", `"${c.title}": repair failed (${errText(e)}).`);
    }
  });
  set("gate", {
    status: remaining ? "warn" : "done",
    detail: fixed || remaining ? `${fixed} sentences repaired${remaining ? `, ${remaining} still flagged in the editor` : ""}` : "All sentences passed",
  });

  // 3. Cover and closing.
  set("frame", { status: "running" });
  let cover: SlideContent = {
    sectionId: "cover", title: docTitle, headline: contents[0]?.headline ?? docTitle, points: [], glossary: [], sources: [],
    contentType: "title", speakerNotes: lang === "ko" ? `이 발표는 ${docTitle}의 내용을 설명합니다.` : `This deck explains ${docTitle}.`, visualIdea: `A striking, abstract hero image that evokes ${docTitle}`,
  };
  let closing: SlideContent = {
    sectionId: "closing", title: lang === "ko" ? "핵심 정리" : "Key takeaways", headline: contents[contents.length - 1]?.headline ?? "",
    points: contents.slice(0, 3).map((c) => c.headline), glossary: [], sources: [], contentType: "summary",
    speakerNotes: "", visualIdea: "A calm, hopeful closing image that suggests momentum and next steps",
  };
  let deckTitle = docTitle;
  if (useGPT) {
    try {
      const r = await openaiJSON<any>({
        key: s.openaiKey, model: s.openaiModel, effort: s.openaiEffort, system: editorSystem(s.audience, lang),
        user: deckUser(docTitle, contents), schemaName: "deck_frame", schema: deckSchema, signal: p.signal,
      });
      deckTitle = r.deckTitle?.trim() || docTitle;
      cover = { ...cover, title: deckTitle, headline: r.coverSubtitle?.trim() || cover.headline, speakerNotes: r.coverNotes || cover.speakerNotes, visualIdea: r.coverVisual || cover.visualIdea };
      closing = {
        ...closing, title: r.closingTitle?.trim() || closing.title, headline: r.closingHeadline?.trim() || closing.headline,
        points: (r.closingPoints ?? []).map((x: string) => x.trim()).filter(Boolean).slice(0, 3), speakerNotes: r.closingNotes || "",
        visualIdea: r.closingVisual || closing.visualIdea,
      };
      if (!closing.points.length) closing.points = contents.slice(0, 3).map((c) => c.headline);
      set("frame", { status: "done" });
    } catch (e) {
      if (isAbort(e)) throw e;
      warn("frame", errText(e));
      set("frame", { status: "warn", detail: "Used a simple cover and summary instead" });
    }
  } else set("frame", { status: "done", detail: "Built from the first and last sections" });

  const all = [cover, ...contents, closing];

  // 4. Designer.
  set("design", { status: "running" });
  let theme: Theme = korean ? sanitizeTheme(PRESET_THEMES[1], true) : PRESET_THEMES[1];
  let layouts: LayoutKind[] = all.map((c, i) => defaultLayout(c, i, all.length));
  let imagePrompts: string[] = all.map((c) => c.visualIdea);
  if (useGemini) {
    try {
      const d = await geminiJSON<{ theme: Partial<Theme>; slides: { index: number; layout: string; imagePrompt: string }[] }>({
        key: s.geminiKey, model: s.geminiTextModel, schema: designSchema, signal: p.signal,
        prompt: designerPrompt({ title: deckTitle, audience: s.audience, korean, slides: all, styleHint: p.styleHint }),
      });
      theme = sanitizeTheme(d.theme ?? {}, korean, theme);
      const byIndex = new Map((d.slides ?? []).map((x) => [Number(x.index), x]));
      layouts = all.map((c, i) => repairLayout(byIndex.get(i)?.layout, c, i, all.length));
      imagePrompts = all.map((c, i) => byIndex.get(i)?.imagePrompt?.trim() || c.visualIdea);
      set("design", { status: "done", detail: `Theme "${theme.name}", ${theme.headingFont} and ${theme.bodyFont}` });
    } catch (e) {
      if (isAbort(e)) throw e;
      if (e instanceof AIError && (e.status === 401 || e.status === 403)) throw e;
      warn("design", errText(e));
      layouts = all.map((c, i) => repairLayout(layouts[i], c, i, all.length));
      set("design", { status: "warn", detail: `Used the preset theme "${theme.name}"` });
    }
  } else {
    if (p.styleHint) {
      const hint = p.styleHint.toLowerCase();
      const preset = PRESET_THEMES.find((t) => hint.includes(t.name.toLowerCase().split(" ")[0])) ?? (/(dark|night|어두)/.test(hint) ? PRESET_THEMES[0] : undefined);
      if (preset) theme = sanitizeTheme(preset, korean, preset);
    }
    set("design", { status: "done", detail: `Preset theme "${theme.name}"` });
  }

  // 5. Illustrator: one image per slide that has an image slot.
  const assets: Record<string, Asset> = {};
  const imageFor: (string | undefined)[] = new Array(all.length);
  if (useGemini && s.generateImages) {
    const targets = all.map((_, i) => i).filter((i) => layouts[i] !== "cards" && layouts[i] !== "steps");
    set("illustrate", { status: "running", detail: `0 / ${targets.length}` });
    let n = 0;
    let authFailed = false;
    await mapLimit(targets, 2, async (i) => {
      if (authFailed) return;
      try {
        const probe = { id: "probe", layout: layouts[i], background: theme.background, elements: [], notes: "", visualPrompt: imagePrompts[i], content: all[i] };
        const { asset } = await generateSlideImage({ slide: probe, theme, settings: s, prompt: imagePrompts[i], signal: p.signal });
        assets[asset.id] = asset;
        imageFor[i] = asset.id;
      } catch (e) {
        if (isAbort(e)) throw e;
        if (e instanceof AIError && (e.status === 401 || e.status === 403)) authFailed = true;
        warn("illustrate", `Slide ${i + 1}: ${errText(e)}`);
      }
      n++;
      set("illustrate", { detail: `${n} / ${targets.length}` });
    });
    const w = steps.find((x) => x.id === "illustrate")!.warnings;
    set("illustrate", { status: w?.length ? "warn" : "done", detail: `${Object.keys(assets).length} images${w?.length ? `, ${w.length} failed (use "Generate image" on those slides)` : ""}` });
  }

  // 6. Layout and fit.
  set("layout", { status: "running" });
  if (p.prepareFonts) await p.prepareFonts(theme);
  const slides = all.map((c, i) => {
    const sl = buildSlide({ layout: layouts[i], content: c, theme, deckTitle, imageAssetId: imageFor[i], measure: p.measure });
    sl.visualPrompt = imagePrompts[i];
    return sl;
  });
  set("layout", { status: "done", detail: `${slides.length} slides` });

  const now = Date.now();
  return {
    id: uid("deck"), title: deckTitle, createdAt: now, updatedAt: now, theme, slides, assets,
    source: { fileName: p.fileName, markdown: p.markdown }, mode: p.mode === "ai" && (useGPT || useGemini) ? "ai" : "draft",
  };
}
