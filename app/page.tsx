import Link from "next/link";
import { LintDemo } from "@/components/LintDemo";

export default function Home() {
  return (
    <main>
      <section className="hero container">
        <p className="eyebrow">For developers who present their own work</p>
        <h1>
          Your coding assistant wrote the docs.
          <br />
          <em>Let each AI do the part it is good at.</em>
        </h1>
        <p className="lead">
          Upload the markdown file your coding assistant produced. GPT rewrites each section into clear, complete sentences.
          Gemini designs the theme and paints the pictures. You edit every text box, shape and picture as its own layer, then export to PowerPoint or Google Slides.
        </p>
        <div className="btn-row">
          <Link className="btn primary lg" href="/studio">Open the Studio</Link>
          <Link className="btn lg" href="/studio?sample=en">Try with a sample file</Link>
        </div>
        <p className="muted small">No account. No server storage. Bring your own OpenAI and Gemini keys, or build a free local draft without any key.</p>
      </section>

      <section className="container band">
        <div className="two-col">
          <div>
            <p className="eyebrow">The problem</p>
            <h2>Great code, unreadable slides</h2>
            <p>
              Coding assistants are excellent at building software and documenting it. Ask the same assistant for a presentation and you tend to get
              plain default styling, lines held together by slashes and arrows, sentences cut down to a single technical term, and abbreviations nobody outside the project knows.
            </p>
            <p>
              Slide Harness treats this as a team problem. The document stays the source of truth, and each model takes the one job it does best.
            </p>
          </div>
          <div className="compare">
            <div className="compare-card before">
              <span className="tag">Typical assistant slide</span>
              <ul>
                <li>Auth: JWT + refresh rotation → httpOnly cookie</li>
                <li>SSR/ISR · course pages</li>
                <li>p95 ↓ 40%</li>
              </ul>
            </div>
            <div className="compare-card after">
              <span className="tag">After the editor pass</span>
              <ul>
                <li>Students stay signed in safely because login tokens are renewed automatically and stored where page scripts cannot read them.</li>
                <li>Course pages are built on the server and refreshed every ten minutes, so new deadlines appear quickly.</li>
                <li>The slowest five percent of page loads became 40 percent faster.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="container">
        <p className="eyebrow">The harness</p>
        <h2>Four roles, one deck</h2>
        <div className="roles">
          <article className="role claude">
            <span className="role-num">1</span>
            <h3>Author</h3>
            <p className="role-who">Your coding assistant (for example Claude)</p>
            <p>Builds the project and writes the developer document. You upload that .md file as it is.</p>
          </article>
          <article className="role gpt">
            <span className="role-num">2</span>
            <h3>Editor</h3>
            <p className="role-who">GPT</p>
            <p>The file is first split at its headings. For each section, GPT picks the takeaway, writes two to four complete supporting sentences, explains every term, and keeps the source lines so you can check them.</p>
          </article>
          <article className="role gemini">
            <span className="role-num">3</span>
            <h3>Designer and illustrator</h3>
            <p className="role-who">Gemini</p>
            <p>Chooses one palette, a font pairing and an art direction, picks a layout for every slide, and paints pictures with no text in them, so every word stays editable.</p>
          </article>
          <article className="role you">
            <span className="role-num">4</span>
            <h3>Director</h3>
            <p className="role-who">You</p>
            <p>Edit any layer: retype text, ask GPT for a rewrite, ask Gemini to change one object or one region of a picture, or lift an object out into its own layer.</p>
          </article>
        </div>
      </section>

      <section className="container band">
        <div className="two-col">
          <div>
            <p className="eyebrow">Try it now, no key needed</p>
            <h2>The readability gate</h2>
            <p>
              Between the editor and the designer, a local checker reads every sentence. It flags fragments, symbol shorthand, note-style Korean endings,
              unexplained acronyms and code identifiers. Failing lines go back to GPT once; anything still flagged is marked on the slide for you.
            </p>
          </div>
          <LintDemo />
        </div>
      </section>

      <section className="container">
        <p className="eyebrow">Layer-level editing</p>
        <h2>Change one thing without regenerating everything</h2>
        <div className="features">
          <div className="feature"><h3>Edit one object</h3><p>Select a picture and describe the change. Only that layer is sent to Gemini; titles and other pictures are untouched.</p></div>
          <div className="feature"><h3>Edit one region</h3><p>Drag a box over part of a picture. The region is cropped, edited and blended back, so pixels outside the box never change.</p></div>
          <div className="feature"><h3>Lift an object</h3><p>Turn something painted into a background into its own transparent layer, and fill the hole it leaves behind.</p></div>
          <div className="feature"><h3>Version history</h3><p>Every edit of a picture is kept. Click an older version to go back; Ctrl+Z undoes any change.</p></div>
          <div className="feature"><h3>Real text, real export</h3><p>Text is never baked into images. The PPTX keeps editable text boxes, separate picture layers and your speaker notes.</p></div>
          <div className="feature"><h3>Google Slides ready</h3><p>Every font is a Google Font. Upload the PPTX to Google Drive and open it with Google Slides to keep editing with your team.</p></div>
        </div>
        <div className="cta-row">
          <Link className="btn primary lg" href="/studio">Make a deck</Link>
          <Link className="btn lg" href="/guide">Read the guide</Link>
        </div>
      </section>

      <footer className="footer container">
        <span>Slide Harness · A three-role slide production tool</span>
        <span className="muted">Keys and decks stay in your browser.</span>
      </footer>
    </main>
  );
}
