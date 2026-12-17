import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Guide" };

const TOC = [
  ["start", "Getting started"],
  ["pipeline", "What happens when you press Generate"],
  ["editing", "Editing layers"],
  ["export", "Export to PowerPoint and Google Slides"],
  ["markdown", "Tips for the markdown file"],
  ["shortcuts", "Keyboard shortcuts"],
  ["trouble", "Troubleshooting"],
  ["privacy", "Privacy and cost"],
];

export default function Guide() {
  return (
    <main className="container guide page">
      <aside className="toc">
        <p className="eyebrow">Guide</p>
        <nav aria-label="Guide sections">
          {TOC.map(([id, label]) => (
            <a key={id} href={`#${id}`}>{label}</a>
          ))}
        </nav>
      </aside>
      <article className="prose">
        <h1>How to use Slide Harness</h1>
        <p className="lead">From a developer document to an editable, designed deck in about two minutes.</p>

        <h2 id="start">Getting started</h2>
        <ol>
          <li>Open <Link href="/settings">Settings</Link>, paste an OpenAI key and a Gemini key, press <b>Test and load models</b> for each, and save. Keys stay in your browser.</li>
          <li>Open the <Link href="/studio">Studio</Link> and drop in the .md file your coding assistant wrote (for example a README, an implementation summary or a design note).</li>
          <li>Review the sections. Untick anything that should not become a slide, and rename a section if its heading is unclear.</li>
          <li>Pick the audience and language, optionally describe a style, and press <b>Generate</b>.</li>
          <li>Edit the result, then press <b>Export PPTX</b>.</li>
        </ol>
        <p>No keys? Press <b>Build a local draft</b>. It picks complete sentences with local rules, applies a preset theme and opens the same editor.</p>

        <h2 id="pipeline">What happens when you press Generate</h2>
        <table className="table">
          <thead><tr><th>Step</th><th>Who</th><th>What it does</th></tr></thead>
          <tbody>
            <tr><td>Split</td><td>Local</td><td>Splits the file at its headings, keeps code blocks intact, merges tiny sections and splits very long ones.</td></tr>
            <tr><td>Edit</td><td>GPT</td><td>One request per section. Returns a title, a one-sentence takeaway, two to four supporting sentences, a glossary, the source lines it used, speaker notes and a picture idea, as strict JSON.</td></tr>
            <tr><td>Readability gate</td><td>Local + GPT</td><td>Checks every sentence for fragments, symbol shorthand, note-style endings, unexplained acronyms and code names. Failing sentences go back to GPT once.</td></tr>
            <tr><td>Cover and closing</td><td>GPT</td><td>Writes the deck title, a subtitle and three takeaways from all section headlines.</td></tr>
            <tr><td>Design</td><td>Gemini</td><td>Picks a palette, a font pairing and an art direction for the whole deck, a layout for each slide, and a picture prompt for each slide.</td></tr>
            <tr><td>Illustrate</td><td>Gemini</td><td>Paints one picture per slide in the shared style, with no text in it, two at a time.</td></tr>
            <tr><td>Layout</td><td>Local</td><td>Places the text into the chosen layout and shrinks each text box until it fits.</td></tr>
          </tbody>
        </table>
        <p>If one step fails for one slide, that slide falls back to a safe result and the step shows a warning. You never lose the whole deck to one bad request.</p>

        <h2 id="editing">Editing layers</h2>
        <ul>
          <li><b>Text:</b> double-click to type on the slide, or use the Inspect tab. <b>Fix readability</b> asks GPT to repair flagged lines; <b>Rewrite</b> follows your own instruction, such as “simpler words”.</li>
          <li><b>Picture, whole object:</b> select it (background pictures are locked, so select them in the Layers tab), describe the change and press <b>Apply edit</b>. Only that picture is sent.</li>
          <li><b>Picture, one region:</b> press <b>Select a region</b>, drag a box, then choose <b>Edit region</b>, <b>Remove object</b> or <b>Lift to new layer</b>. Outside the box nothing changes.</li>
          <li><b>New object:</b> <b>AI object</b> in the toolbar paints a single object on a transparent background in the deck’s style.</li>
          <li><b>Versions:</b> every picture keeps its last ten versions. Click one to switch back.</li>
          <li><b>Layout:</b> the Slide tab can rebuild a slide in another layout, keeping its picture.</li>
          <li><b>Theme:</b> the Theme tab recolours and re-fonts every slide at once.</li>
        </ul>

        <h2 id="export">Export to PowerPoint and Google Slides</h2>
        <p><b>Export PPTX</b> downloads a 16:9 PowerPoint file. Text stays editable, every layer is a separate object, and speaker notes are included.</p>
        <p>To continue in Google Slides: open Google Drive, choose <b>New → File upload</b>, upload the PPTX, then open it with <b>Google Slides</b>. Or, inside an existing presentation, use <b>File → Import slides</b>. All fonts are Google Fonts, so they render the same.</p>

        <h2 id="markdown">Tips for the markdown file</h2>
        <ul>
          <li>Headings drive the slides. One <code>##</code> section becomes one slide.</li>
          <li>Ask your coding assistant for a short “what, why, how, results” document; you get better slides than from a changelog.</li>
          <li>Keep real numbers in the document. The editor is told never to invent facts, so it can only use what is there.</li>
        </ul>

        <h2 id="shortcuts">Keyboard shortcuts</h2>
        <table className="table">
          <tbody>
            <tr><td>Ctrl/⌘ + Z, Ctrl/⌘ + Shift + Z or Ctrl + Y</td><td>Undo, redo</td></tr>
            <tr><td>Delete or Backspace</td><td>Delete the selected layer</td></tr>
            <tr><td>Ctrl/⌘ + D</td><td>Duplicate the selected layer</td></tr>
            <tr><td>Arrow keys (Shift for 10 px)</td><td>Nudge the selected layer</td></tr>
            <tr><td>Esc</td><td>Leave region mode, or deselect</td></tr>
            <tr><td>Arrows, Space, Page Up/Down</td><td>Move between slides while presenting</td></tr>
          </tbody>
        </table>

        <h2 id="trouble">Troubleshooting</h2>
        <dl className="faq">
          <dt>“This model is not available to your key.”</dt>
          <dd>Model names change. Go to Settings, press <b>Test and load models</b>, and pick a model from the list.</dd>
          <dt>“Rate limit or quota reached.”</dt>
          <dd>Wait a minute and press Generate again, or check billing for that key. Image models usually need billing enabled on the Google side.</dd>
          <dt>A picture was blocked or came back without an image.</dt>
          <dd>Rephrase the instruction with concrete, neutral words, or use <b>Generate slide picture</b> again.</dd>
          <dt>My decks are gone.</dt>
          <dd>Decks live in this browser’s storage. Clearing site data removes them. Use <b>Backup</b> in the Studio to keep a file copy.</dd>
        </dl>

        <h2 id="privacy">Privacy and cost</h2>
        <p>The site is static. There is no backend, database or analytics. Your file, keys and decks stay in your browser; section text goes to OpenAI and picture requests go to Google only when you run a step. A ten-section deck makes about 13 OpenAI requests, 1 Gemini text request and up to 12 Gemini image requests; check each provider’s current price list.</p>
      </article>
    </main>
  );
}
