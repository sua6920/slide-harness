# Slide Harness

**Turn the markdown file your coding assistant wrote into a designed, editable slide deck.**
GPT edits the words, Gemini designs and paints, and you edit every layer before exporting to PowerPoint or Google Slides.

- **Live site:** {{VERCEL_URL}}
- **PRD and AI development report:** [`docs/`](docs/)

## Why

Coding assistants such as Claude are excellent at building software and documenting it. Their slides, however, tend to have default styling, lines held together by `/` and `→`, sentences cut down to one technical term, and unexplained abbreviations. Slide Harness splits the work by role:

| Role | Who | Job |
|---|---|---|
| Author | Your coding assistant | Writes the developer document (`.md`) you upload |
| Editor | GPT (OpenAI Responses API) | Per section: picks the takeaway, writes 2–4 complete sentences, explains terms, keeps source lines |
| Designer and illustrator | Gemini (text and image models) | Palette, fonts, art direction, one layout per slide, text-free pictures, object and region edits |
| Director | You | Edit any text box, shape or picture as its own layer, then export |

## Main features

- **Markdown splitting** at headings that never breaks code blocks; you review, rename or untick sections before anything is sent.
- **GPT editor pass** with strict JSON schemas (title, headline, points, glossary, source lines, speaker notes, picture idea).
- **Readability gate**: a local linter flags fragments, symbol shorthand, Korean note-style endings, unexplained acronyms and code identifiers; failing lines go back to GPT once.
- **Gemini design pass**: one theme (contrast-checked colours, Google Fonts only, Hangul-capable fonts for Korean decks) and a layout per slide from eight templates, with automatic text fitting.
- **Gemini pictures** with no text in them, so every word stays editable.
- **Layer editor**: drag, resize, snap, inline text editing, layers panel (hide, lock, reorder, rename), undo/redo, themes, layout switching, presenter mode.
- **Per-object AI editing**: edit one picture layer only; edit one *region* (crop, edit, feathered paste-back so outside pixels never change); remove an object; lift an object into its own transparent layer; generate new transparent objects; version history.
- **PPTX export** (16:9) with real text boxes, separate picture layers and speaker notes. Opens in PowerPoint, Keynote and Google Slides.
- **Local draft mode** without any API key.
- **Privacy**: no backend. Keys, files and decks stay in the browser (localStorage or sessionStorage for keys, IndexedDB for decks). The browser calls OpenAI and Google directly.

## Run locally

Requirements: Node.js 20 or newer.

```bash
git clone https://github.com/sua6920/slide-harness.git
cd slide-harness
npm install
npm run dev        # http://localhost:3000
```

Other scripts:

```bash
npm test           # 28 unit and integration tests (Vitest)
npm run typecheck  # TypeScript
npm run build      # production build
```

Open **Settings** in the app to add your own OpenAI and Gemini API keys, then press **Test and load models** to choose from the models your keys can use. No `.env` file is needed.

## Deploy

The app is fully static, so it deploys to Vercel with no configuration: import the repository at vercel.com/new and press Deploy.

## Project structure

```
app/                 Pages: / (home), /studio, /guide, /settings
components/          Nav, settings form, landing demo
components/studio/   Upload, section review, pipeline progress, deck list
components/editor/   Slide renderer, editor shell, inspector, layers/slide/theme panels
lib/markdown.ts      Heading-based splitter
lib/lint.ts          Readability linter
lib/pipeline.ts      The harness: editor → gate → frame → designer → illustrator → layout
lib/ai/              OpenAI and Gemini clients, prompts and schemas, editor actions
lib/layouts.ts       Eight layout templates and text fitting
lib/image.ts         Crop, feathered composite, chroma-key cut-out
lib/pptx.ts          PPTX export (pptxgenjs)
tests/               Vitest tests
public/samples/      English and Korean sample documents
docs/                PRD and AI development report (HTML sources and PDFs)
```

## Tech

Next.js 16 (App Router, static pages), React 19, TypeScript, plain CSS, pptxgenjs, idb-keyval, Vitest.
