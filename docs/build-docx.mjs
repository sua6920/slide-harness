// Builds docs/PRD.docx and docs/AI_Development_Report.docx (editable Word files).
// Usage: node docs/build-docx.mjs
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, LevelFormat, Packer, PageNumber, Paragraph,
  ShadingType, Table, TableCell, TableRow, TextRun, WidthType,
} from "docx";

const here = path.dirname(fileURLToPath(import.meta.url));
const VERCEL = "https://slide-harness.vercel.app";
const GITHUB = "https://github.com/sua6920/slide-harness";
const DATE = "17 December 2026";
const FONT = "Calibri";
const INK = "1B1A17";
const MUTED = "5E584D";
const LINE = "D9D1C2";
const HEAD_FILL = "EFEAE0";
const CONTENT_W = 9638; // A4 width minus 2 cm margins on each side, in DXA

// ---------- small builders ----------
/** Text with **bold** segments. */
function runs(text, base = {}) {
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((t) =>
    t.startsWith("**") ? new TextRun({ ...base, text: t.slice(2, -2), bold: true }) : new TextRun({ ...base, text: t }),
  );
}
const P = (text, opts = {}) => new Paragraph({ children: runs(text, opts.run), spacing: { after: 120 }, ...opts.para });
const H1 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(text)] });
const H2 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(text)] });
const bullets = (items, level = 0) => items.map((t) => new Paragraph({ numbering: { reference: "bullets", level }, children: runs(t), spacing: { after: 60 } }));
let listNo = 0;
const numbered = (items) => {
  const ref = `num${++listNo}`;
  return items.map((t) => new Paragraph({ numbering: { reference: ref, level: 0, instance: listNo }, children: runs(t), spacing: { after: 60 } }));
};
const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const borders = { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder };
function table(header, rows, ratios) {
  const total = ratios.reduce((a, b) => a + b, 0);
  const widths = ratios.map((r) => Math.round((r / total) * CONTENT_W));
  widths[widths.length - 1] = CONTENT_W - widths.slice(0, -1).reduce((a, b) => a + b, 0);
  const cell = (text, i, head) =>
    new TableCell({
      width: { size: widths[i], type: WidthType.DXA },
      borders,
      shading: head ? { type: ShadingType.CLEAR, fill: HEAD_FILL, color: "auto" } : undefined,
      margins: { top: 70, bottom: 70, left: 110, right: 110 },
      children: String(text).split("\n").map((line) => new Paragraph({ children: runs(head ? `**${line}**` : line, { size: 19 }), spacing: { after: 40 } })),
    });
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({ tableHeader: true, children: header.map((h, i) => cell(h, i, true)) }),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, i, false)) })),
    ],
  });
}
const spacer = () => new Paragraph({ children: [], spacing: { after: 60 } });
/** Shaded box with a coloured left rule, for key messages. */
const callout = (lines, color = "C2603F", fill = "FBF4F1") =>
  lines.map((t, i) =>
    new Paragraph({
      children: runs(t),
      shading: { type: ShadingType.CLEAR, fill, color: "auto" },
      border: { left: { style: BorderStyle.SINGLE, size: 24, color, space: 8 } },
      indent: { left: 160, right: 160 },
      spacing: { before: i === 0 ? 120 : 0, after: i === lines.length - 1 ? 180 : 60 },
    }),
  );
/** Monospace block for prompts. */
const codeBlock = (text) =>
  text.split("\n").map((line, i, all) =>
    new Paragraph({
      children: [new TextRun({ text: line || " ", font: "Consolas", size: 18 })],
      shading: { type: ShadingType.CLEAR, fill: "F4F1EA", color: "auto" },
      indent: { left: 160, right: 160 },
      spacing: { before: i === 0 ? 80 : 0, after: i === all.length - 1 ? 160 : 0 },
    }),
  );
function cover(kicker, title, subtitle, meta) {
  return [
    new Paragraph({ children: [new TextRun({ text: kicker.toUpperCase(), size: 17, bold: true, color: MUTED, characterSpacing: 20 })], spacing: { after: 120 } }),
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(title)] }),
    new Paragraph({ children: [new TextRun({ text: subtitle, size: 24, color: "4B463C" })], spacing: { after: 200 } }),
    ...meta.map(([k, v]) => new Paragraph({ children: [new TextRun({ text: `${k}:  `, bold: true, color: MUTED, size: 20 }), new TextRun({ text: v, size: 20 })], spacing: { after: 40 } })),
    new Paragraph({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: INK, space: 6 } }, spacing: { after: 240 } }),
  ];
}

function makeDoc(title, children) {
  const numberingConfigs = [
    { reference: "bullets", levels: [0, 1].map((level) => ({ level, format: LevelFormat.BULLET, text: level ? "–" : "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360 + level * 360, hanging: 260 } } } })) },
    ...Array.from({ length: 12 }, (_, k) => ({ reference: `num${k + 1}`, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 300 } } } }] })),
  ];
  return new Document({
    title,
    creator: "Slide Harness team",
    styles: {
      default: { document: { run: { font: FONT, size: 21, color: INK }, paragraph: { spacing: { line: 276 } } } },
      paragraphStyles: [
        { id: "Title", name: "Title", basedOn: "Normal", next: "Normal", run: { font: "Georgia", size: 52, color: INK }, paragraph: { spacing: { before: 0, after: 120 }, keepNext: true } },
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: "Georgia", size: 32, color: INK }, paragraph: { spacing: { before: 360, after: 140 }, keepNext: true, outlineLevel: 0, border: { top: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 6 } } } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 23, bold: true, color: INK }, paragraph: { spacing: { before: 220, after: 100 }, keepNext: true, outlineLevel: 1 } },
      ],
    },
    numbering: { config: numberingConfigs },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${title}  ·  `, size: 16, color: MUTED }), new TextRun({ children: [PageNumber.CURRENT], size: 16, color: MUTED })] })] }) },
      children,
    }],
  });
}

// ---------- PRD ----------
const prd = [
  ...cover("Introduction to AI Programming · Assignment 3 · Product Requirements Document", "Slide Harness",
    "An AI presentation design tool: it turns the markdown document a coding assistant wrote into a professionally designed, fully editable slide deck.",
    [["Document", "PRD, version 1.1"], ["Date", DATE], ["Live service", VERCEL], ["Source code", GITHUB]]),

  H1("1. Product overview"),
  ...callout([
    "**Core purpose: presentation design.** Slide Harness exists to produce well-designed PowerPoint slides. Everything else in the product (splitting the document, rewriting sentences, checking readability) serves one goal: a deck that looks professionally designed and that the audience can follow.",
  ]),
  P("**Main idea.** Developers increasingly build their projects with AI coding assistants such as Claude. These assistants write code and documentation very well, but the slides they make are poorly designed: default styling, no visual hierarchy, no pictures, and text that is crammed into lists held together by symbols such as “/” and “→”. A student or developer who must present the project then spends hours redesigning the slides by hand."),
  P("Slide Harness hands **presentation design** to the model that is best at visual work and keeps every other job in a supporting role, the way a production team works:"),
  ...bullets([
    "**Gemini, the designer and illustrator (the main job):** chooses one coherent visual theme for the whole deck (colour palette with contrast checks, heading and body fonts, art direction), picks a layout for every slide from eight professional templates, and paints a picture for each slide in a single shared style. Pictures contain no text, so every word stays editable.",
    "**GPT, the copy editor (supporting role):** prepares the words so that they fit the design. For each section it picks the main takeaway and writes short, complete sentences that read well on a slide.",
    "**The coding assistant, the author:** remains the source of the facts through the uploaded .md file.",
    "**The user, the art director:** adjusts the design layer by layer in the editor (move, resize, recolour, change layout, edit one object or one region of a picture with Gemini) and exports a PPTX that opens in PowerPoint and Google Slides.",
  ]),
  P("**Problem addressed.** Making a technical presentation look professional takes design skill and time that developers and students usually lack, and a single general-purpose AI model does not produce good slide design."),

  H1("2. Target users"),
  table(["User", "Needs and pain points", "Expected usage"], [
    ["**Students presenting projects**\n(course demos, capstone reviews)", "Built a project with an AI assistant and must present it within a day. Have no design skills, and assistant-made slides look plain and unprofessional.", "Upload the summary, let Gemini design the deck, adjust a few layers, export to Google Slides to rehearse with teammates."],
    ["**Developers reporting to stakeholders**", "Need a polished sprint or project review deck for managers and clients; the facts are already in a design note but there is no time to design slides.", "Generate a designed deck, swap one picture region, present from the browser or export to PowerPoint."],
    ["**Korean-speaking teams**", "Slide design with Korean text needs Hangul-capable fonts, and Korean assistant notes use note-style endings (개조식) that look unfinished on slides.", "Use the Korean interface; the designer switches to Hangul fonts and the editor writes full “합니다” sentences."],
  ], [22, 43, 35]),

  H1("3. Project goals"),
  ...numbered([
    "**Professional design by default (primary goal):** every generated deck has one consistent theme, readable colour contrast (WCAG checks), matched fonts, a suitable layout per slide and a consistent illustration style, with no overlapping or overflowing text.",
    "**Fully editable design:** no text is baked into pictures; every text box, shape and picture is a separate layer in the editor and in the exported PPTX, so the user can refine the design freely.",
    "**Targeted design edits:** the user can redesign one picture, or one region of one picture, without regenerating the rest of the slide.",
    "**Slide-ready text:** headlines and points are short, complete sentences that fit their boxes; at least 90% pass the readability check after the automatic repair pass.",
    "**Speed:** a 10-section document becomes a complete, illustrated deck in about two minutes, with live progress for each step.",
    "**Releasable service:** works with real OpenAI and Gemini APIs using each user’s own keys, stores nothing on a server, offers a free no-key draft mode and is deployed publicly on Vercel.",
  ]),

  H1("4. Core user scenario"),
  ...callout([
    "**Minji**, a third-year student, built a campus meal-recommendation app with Claude. Her project review with the professor is tomorrow morning, and the only material she has is Claude’s markdown summary, full of lines such as “메뉴 크롤러 → 매일 06:00 실행 → upsert”. She has no time and no design skills to build a good-looking deck.",
  ], "3A56D4", "F3F5FD"),
  ...numbered([
    "She opens Slide Harness, goes to **설정 (Settings)**, pastes her OpenAI and Gemini keys and presses **연결 확인 및 모델 불러오기 (Test and load models)**. Both keys work.",
    "In the **스튜디오 (Studio)** she drops in the file. It is split into seven sections; she unticks the testing section.",
    "She writes the style wish “calm, modern, campus green” for the designer and presses **AI로 생성 (Generate with AI)**. The progress list shows GPT preparing the copy, then Gemini choosing a theme and layouts and painting seven pictures in one style.",
    "The editor opens with a fully designed deck: a cover, split layouts with illustrations, a step diagram for the recommendation logic and a closing slide.",
    "On slide 4 she dislikes a laptop in the picture. She selects the picture, chooses **영역 선택 (Select a region)**, drags a box around the laptop and types “replace it with a tray of Korean school lunch”. Only that region is repainted.",
    "She tries another theme colour in the **테마 (Theme)** tab, then presses **PPTX 내보내기 (Export PPTX)** and opens the file in Google Slides to rehearse with her teammate.",
  ]),

  H1("5. Feature list"),
  P("Design features come first because presentation design is the product’s main job."),
  table(["Feature", "Description", "Priority"], [
    ["**Gemini deck design**", "One theme for the whole deck: six colours with contrast checks, two Google Fonts, one art direction. One of eight layouts per slide (cover, image left or right, full-bleed panel, cards, steps, statement, closing), validated against the content.", "Must-have"],
    ["**Gemini illustrations**", "One picture per slide in the shared art style, generated without any text so the design stays editable.", "Must-have"],
    ["**Layout engine and auto-fit**", "Fixed margins and grids so text never collides with pictures; font size shrinks until text fits its box.", "Must-have"],
    ["**Layer design editor**", "Select, drag, resize, snap, inline text editing, layers panel (hide, lock, reorder, rename), undo and redo, autosave.", "Must-have"],
    ["**PPTX export**", "16:9 file with editable text boxes, separate picture and shape layers and speaker notes; opens in PowerPoint and Google Slides with the same fonts.", "Must-have"],
    ["Markdown upload and section review", "Upload by drag and drop, file picker or paste; split at headings without breaking code blocks; rename or exclude sections.", "Must-have"],
    ["GPT copy editing", "One request per section with a strict JSON schema: title, one-sentence takeaway, two to four supporting sentences, glossary, source lines, speaker notes and a picture idea for the designer.", "Must-have"],
    ["Readability gate", "Local check for fragments, symbol shorthand, Korean note-style endings, long sentences, unexplained acronyms and code identifiers; one automatic GPT repair pass.", "Must-have"],
    ["Settings with your own keys, Korean UI", "Keys stored only in the browser; key test; model lists loaded from each provider; the whole interface is in Korean.", "Must-have"],
    ["**Edit one picture or one region**", "Send only one layer to Gemini; or crop a region, repaint it and blend it back so outside pixels never change.", "Should-have"],
    ["**Lift object to a layer, AI objects**", "Turn part of a picture into its own transparent layer; create new transparent objects in the deck style.", "Should-have"],
    ["**Theme panel and layout switch**", "Recolour and re-font the whole deck at once; rebuild one slide in another layout while keeping its picture.", "Should-have"],
    ["GPT rewrite of a text box", "“Fix readability” for flagged lines, or a custom instruction such as “simpler words”.", "Should-have"],
    ["Local draft mode", "Build a deck with a preset designer theme and local rules, without any key.", "Should-have"],
    ["Presenter mode, version history, backups", "Full-screen presenting; last ten versions of every picture; deck backup and restore as a file.", "Nice-to-have"],
    ["Google Slides add-on", "Run the same workflow inside Google Slides; planned after launch because Marketplace publication requires Google review.", "Nice-to-have (future)"],
  ], [25, 58, 17]),

  H1("6. Page structure"),
  table(["Page", "Purpose and main sections"], [
    ["**홈 (Home)** /", "Explains the value: hero with call to action, a “before and after” example of assistant slides, the four roles with Gemini as the designer, a live readability checker that works without a key, and the layer-design features."],
    ["**스튜디오 (Studio)** /studio", "The service itself, in four views: (1) upload and saved decks; (2) section review with audience, language and design style options; (3) pipeline progress per step and role; (4) the design editor with slide rail, canvas and toolbar, and Inspect, Layers, Slide and Theme panels."],
    ["**사용 안내 (Guide)** /guide", "Why API keys are needed, step-by-step instructions, what each pipeline step does, design editing, exporting to Google Slides, shortcuts, troubleshooting, privacy and cost."],
    ["**설정 (Settings)** /settings", "API keys (show, test, remember or session only, remove), model selection from live lists, picture resolution, default audience and language."],
  ], [22, 78]),

  H1("7. Technical requirements"),
  ...bullets([
    "**Framework:** Next.js 16 (App Router) with React 19 and TypeScript; every page is statically generated, so there is no backend server or database.",
    "**Styling:** one hand-written CSS file with design tokens; Inter, Instrument Serif, Noto Sans KR and Noto Serif KR through next/font.",
    "**AI providers, called directly from the browser** (both APIs allow cross-origin requests, which was verified):",
  ]),
  ...bullets([
    "Gemini API generateContent with JSON output for the designer role (default gemini-3.8-flash) and image output for the illustrator role (default gemini-nano-banana-3; 16:9 and other aspect ratios; transparent backgrounds where supported).",
    "OpenAI Responses API with Structured Outputs (text.format of type json_schema, strict) for the copy editor role (default gpt-6.2-sol, low reasoning effort).",
    "Model IDs are configurable and can be loaded from each provider’s model list, because names change often.",
  ], 1),
  ...bullets([
    "**API integration model (bring your own key):** the integration is built in, but the public site ships without the operator’s keys, because a key in a public web page could be used by anyone. Each user enters their own key in Settings; until then the Studio explains this and offers the free draft mode.",
    "**Reliability:** timeouts, retries with backoff for rate limits and server errors, per-step fallbacks and plain-language error messages with hints.",
    "**Storage:** keys in localStorage or sessionStorage; decks and pictures in IndexedDB.",
    "**Image processing:** HTML canvas for cropping, feathered compositing and chroma-key cut-outs.",
    "**Export:** pptxgenjs in the browser.",
    "**Quality:** Vitest unit and integration tests, TypeScript strict mode and a production build check.",
    "**Deployment:** GitHub repository imported into Vercel; security headers in next.config.ts.",
  ]),

  H1("8. Design requirements"),
  H2("8.1 Design of the generated slides (the product’s main output)"),
  ...bullets([
    "**One coherent theme per deck:** six colours (background, panel, titles, accent, body, muted) chosen by Gemini, with WCAG contrast checks that correct unreadable combinations.",
    "**Typography:** one heading font and one body font, chosen only from Google Fonts so the deck looks identical in Google Slides; Hangul-capable fonts are used automatically for Korean decks.",
    "**Layouts:** eight templates on a 1280 × 720 grid with fixed margins, chosen per slide to match the content type (for example, steps for a process, cards for a comparison).",
    "**Illustrations:** one art direction for every picture; no text, letters, logos or interface screenshots inside pictures.",
    "**Text that fits the design:** short, complete sentences; automatic font fitting so nothing overflows its box.",
  ]),
  H2("8.2 Design of the web application"),
  ...bullets([
    "**Visual style:** calm “paper and ink” look so the user’s slides, not the tool, stand out: warm off-white background (#F4F1EA), near-black ink (#16140F), serif display headings and a clean sans-serif interface font.",
    "**Colour as meaning:** each role has one colour used everywhere: clay for the author, green for GPT, blue for Gemini.",
    "**Language:** the whole interface is in Korean; long Korean labels are kept on one line so buttons never break mid-word.",
    "**Layout:** marketing pages use a centred 1160 px column; the editor uses a three-column workspace (slide rail, canvas, panels) that fills the screen.",
    "**Navigation:** a sticky top bar (홈, 스튜디오, 사용 안내, 설정) with the current page highlighted; inside the Studio, a linear flow (upload, review, build, edit) with a back button at each step.",
    "**UX principles:** show before sending, never lose work (autosave, undo, version history, per-step fallbacks), explain errors in plain words with a fix, keep everything editable, work without keys.",
  ]),

  H1("9. Milestones"),
  table(["Milestone", "Deliverable", "Status"], [
    ["M1. PRD", "This document: goals, users, features, pages, technical and design requirements.", "Complete"],
    ["M2. Design core", "Layout templates, theme rules and contrast checks, auto-fit, markdown splitter, readability linter, draft mode, with tests.", "Complete"],
    ["M3. AI pipeline", "Gemini designer and illustrator, GPT copy editor, prompts and schemas, repair pass and fallbacks, request-shape tests.", "Complete"],
    ["M4. Design editor", "Slide renderer, drag and resize, inspector, layers, undo, PPTX export.", "Complete"],
    ["M5. Final implementation", "Region editing, object lifting, theme panel, presenter mode, Home, Guide and Settings pages, Korean interface, README.", "Complete"],
    ["M6. Vercel deployment", `Public deployment at ${VERCEL}; submission on ${DATE}.`, "Complete"],
    ["Post-launch", "Google Slides add-on, more layout templates, shared team decks.", "Planned"],
  ], [24, 58, 18]),
];

// ---------- AI development report ----------
const report = [
  ...cover("Introduction to AI Programming · Assignment 3 · AI Development Report", "AI-Assisted Development and Deployment Report",
    "How Slide Harness, an AI presentation design tool, was planned, built, tested and deployed with an AI coding agent.",
    [["Project", "Slide Harness: AI presentation (PPT) design from developer documents"], ["Date", DATE], ["Vercel deployment", VERCEL], ["GitHub repository", GITHUB]]),

  H1("1. AI tools used"),
  table(["Tool", "How it was used"], [
    ["**Claude Code** (desktop app, model Claude Opus 5.5)", "The main development tool. Working as an agent on my computer, it read the assignment PDF, asked me the open design decisions, wrote the code, ran the tests and the production build, tested the site in its built-in browser, created the GitHub repository, and drafted the PRD and this report."],
    ["Web search and page reading inside Claude Code", "Checked the current OpenAI and Gemini API documentation (model IDs, request and response formats, image generation and editing options), because these change often."],
    ["**Gemini API** and **OpenAI API**", "Not development tools but parts of the product. Gemini is the deck designer and illustrator, which is the product’s main job; GPT is the copy editor that prepares text for the design. During development both were called with invalid test keys to confirm that the real endpoints accept browser requests and return the expected errors."],
  ], [30, 70]),

  H1("2. Tasks I asked the AI to help with"),
  ...bullets([
    "Turning my idea, an AI tool whose main job is **PowerPoint design**, into a concrete product, architecture and division of roles between models.",
    "Researching current API details: model names, Gemini image generation and editing, Gemini JSON output, the OpenAI Responses API structured-output format, and browser (CORS) access.",
    "Implementing the service: the design pipeline (theme, layouts, illustrations), layout engine and auto-fit, layer design editor, picture region editing, PPTX export, markdown splitter, readability checker, and the Home, Studio, Guide and Settings pages.",
    "Translating the whole interface into Korean after deployment.",
    "Writing automated tests, running the build and testing the site in a browser.",
    "Finding and fixing bugs.",
    "Writing the README, the PRD and this report, and publishing the code on GitHub.",
  ]),

  H1("3. Representative prompts"),
  H2("Prompt 1: the initial request (translated from Korean)"),
  ...codeBlock(`Read these assignment instructions and give me a submission I can hand in right away.
Write the report in English. I want to make an app that creates PowerPoint decks. Like a
harness: Gemini, which is good at generating images and lets you edit each layer and each
object of a generated image, plus: I upload the markdown file in which Claude explained the
code it developed, and GPT finds the important sentences in each split of the markdown and
places them inside the slides Gemini made. The reason: Claude is good at development, but
when you make a PPT with Claude the design and formatting are bad, it overuses symbols like
. and /, does not write complete sentences, and abbreviates so much that people find it hard
to understand. Do not build a mock and do not connect APIs carelessly.`),
  H2("Prompt 2: my answers to the agent’s design questions"),
  P("Before writing code, the agent asked four multiple-choice questions. My answers worked as instructions:"),
  ...codeBlock(`Form:        Web app + PPTX export (a Google Slides add-on needs Google review first)
API keys:    Bring your own key, stored only in each user's browser
Deployment:  Create a public GitHub repository and push; I import it into Vercel myself
Testing:     Continue without real keys`),
  H2("Prompt 3: feedback after deployment (translated from Korean)"),
  ...codeBlock(`https://slide-harness.vercel.app/studio works well. But it says "to use AI, add at least
one API key or use localhost". What does that mean? Didn't you integrate the API?
Also, make the app UI Korean. And from now on, make the reports as .docx so I can edit them.
Emphasize that PPT design is the main job.`),
  H2("Instruction written for a model inside the product (shortened)"),
  P("The product depends on prompts. This is part of the copy editor instruction sent to GPT for every section, so that its text fits Gemini’s slide design:"),
  ...codeBlock(`You are the EDITOR in a three-role slide production harness ...
1. The headline and every point are complete, grammatical sentences with a subject and a
   verb, ending with a period.
2. Never use "/", "→", "->", "&", "+", "·" or similar symbols in place of words.
3. Never leave a technical term or acronym unexplained ...
7. Keep names, numbers and facts exactly as in the source. Never invent facts.
11. visualIdea: one concrete visual scene for the designer ... no text, letters, numbers,
    logos, user interface screenshots or code.`),

  H1("4. What was modified or improved"),
  ...bullets([
    "**Design became the centre of the product.** My first idea was “GPT picks sentences and Gemini makes slides”. The final version makes presentation design the main job: Gemini designs one theme, a layout per slide and a matching set of pictures, and GPT’s role was narrowed to preparing short sentences that fit that design.",
    "**Scope decisions made by me.** I chose a web app with PPTX export over a Google Slides add-on so the service could be released today, and “bring your own key” so a public site cannot spend my API credit.",
    "**No backend.** The agent first planned a server to relay API calls. After it verified that both APIs accept browser requests, the design changed to direct browser calls, so keys never reach any server and large images are not limited by Vercel request limits.",
    "**Clearer explanation of the API integration.** After deploying, I misread the message “add at least one key to use AI” as meaning the API was not connected. The message, the Guide and the PRD now explain that the integration is built in and only each user’s own key is missing.",
    "**Korean interface.** All pages, buttons, error messages, progress steps and readability messages were translated into Korean, and Korean web fonts were added. Messages sent to the models stay in English, because the prompts were written and tested in English.",
    "**Model names are not hard-coded.** Settings loads the real model list for the user’s key, and every model is configurable.",
    "**Text never inside images, and region edits that cannot damage the rest of a picture.** A selected region is cropped, repainted alone and blended back with a soft edge, so pixels outside the box are guaranteed unchanged.",
    "**Editable Word reports.** The PRD and this report are generated as .docx files so I can edit them myself.",
  ]),

  H1("5. Bugs, errors and limitations"),
  table(["Problem", "How it was found", "Fix"], [
    ["Short ## sections were merged into the introduction, so a 5-section file produced only 3 slides.", "Integration test", "Only nearly empty sections or ### subsections are merged."],
    ["The draft sentence splitter cut “2.8s” at the decimal point.", "Browser test", "Split only where punctuation is followed by a space; regression test added."],
    ["Layer panel buttons were pushed off-screen by long layer names.", "Browser test", "Fixed the grid column so names shrink with an ellipsis."],
    ["After the Korean translation, the editor’s status pills wrapped one character per line on narrow screens, because Korean can break between any two characters.", "Browser test of the Korean UI", "Labels and buttons keep one line (white-space: nowrap; word-break: keep-all) and the draft label was shortened."],
    ["Three tests still expected the old English error messages after translation.", "Test run", "Updated the tests; the repair prompt now sends English rule descriptions to GPT instead of the Korean UI messages."],
    ["An AI edit that finished after the user switched slides could be written to the wrong slide.", "Code review", "Results are applied by layer ID across the whole deck."],
    ["Region overlay could be blocked by layers above a picture.", "Code review", "The overlay is drawn above all layers."],
    ["The linter flagged “JSON” as an unexplained acronym.", "Unit test", "Added common technical acronyms to an allow list."],
  ], [42, 18, 40]),
  H2("Verification performed"),
  ...bullets([
    "28 automated tests pass: layouts and auto-fit, themes and contrast, PPTX contents (slide count, 16:9 size, fonts, notes, hidden layers excluded), the full AI pipeline with intercepted network calls (exact Gemini and OpenAI request shapes, schema fallback, repair pass, per-section fallback), splitter, linter and the rejected-key error path.",
    "TypeScript strict check and the Next.js production build pass.",
    "In a real browser: Korean home page, upload, section review, draft deck generation and the design editor (select, drag, undo, inline editing, picture upload, region selection, error messages).",
    `The deployed site at ${VERCEL} loads and works.`,
  ]),
  H2("Known limitations"),
  ...bullets([
    "A full generation with paid OpenAI and Gemini keys was not run during development, because I chose to continue without keys. Request formats are covered by tests, and the app shows each provider’s exact error with a hint if a model or option is not accepted.",
    "Region edits can leave a faint seam when the model changes the lighting; the soft edge reduces but does not remove this.",
    "Decks are stored per browser; the Backup button exports a file copy.",
    "A Google Slides add-on is not included; decks reach Google Slides through PPTX upload with editable text.",
  ]),

  H1("6. Deployment"),
  P(`The source code is on GitHub at **${GITHUB}**. The repository was imported into Vercel with the default Next.js settings; no environment variables are needed because each user supplies their own keys.`),
  P(`**Final Vercel deployment URL: ${VERCEL}**`),
];

for (const [name, title, body] of [["PRD.docx", "Slide Harness PRD", prd], ["AI_Development_Report.docx", "Slide Harness AI Development Report", report]]) {
  writeFileSync(path.join(here, name), await Packer.toBuffer(makeDoc(title, body)));
  console.log(`wrote docs/${name}`);
}
