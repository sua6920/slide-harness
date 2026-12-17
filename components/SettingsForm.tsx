"use client";
import { useEffect, useState } from "react";
import { listGeminiModels } from "@/lib/ai/gemini";
import { AIError } from "@/lib/ai/http";
import { listOpenAIModels } from "@/lib/ai/openai";
import { clearKeys, DEFAULT_SETTINGS, loadSettings, saveSettings, Settings } from "@/lib/settings";

type Check = { state: "idle" | "checking" | "ok" | "error"; msg?: string };

export function SettingsForm() {
  const [s, setS] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [show, setShow] = useState(false);
  const [saved, setSaved] = useState(false);
  const [oa, setOa] = useState<Check>({ state: "idle" });
  const [gm, setGm] = useState<Check>({ state: "idle" });
  const [oaModels, setOaModels] = useState<string[]>([]);
  const [gmText, setGmText] = useState<string[]>([]);
  const [gmImage, setGmImage] = useState<string[]>([]);

  useEffect(() => {
    setS(loadSettings());
    setReady(true);
  }, []);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    setS((x) => ({ ...x, [k]: v }));
    setSaved(false);
  };

  const describe = (e: unknown) => (e instanceof AIError ? `${e.message}${e.hint ? ` ${e.hint}` : ""}` : (e as Error).message);

  const checkOpenAI = async () => {
    setOa({ state: "checking" });
    try {
      const models = await listOpenAIModels(s.openaiKey.trim());
      setOaModels(models);
      const has = models.includes(s.openaiModel);
      setOa({ state: "ok", msg: `Key works. ${models.length} chat models available.${has ? "" : ` "${s.openaiModel}" is not in your list; pick one below.`}` });
    } catch (e) {
      setOa({ state: "error", msg: describe(e) });
    }
  };

  const checkGemini = async () => {
    setGm({ state: "checking" });
    try {
      const { text, image } = await listGeminiModels(s.geminiKey.trim());
      setGmText(text);
      setGmImage(image);
      const missing = [s.geminiTextModel, s.geminiImageModel].filter((m) => ![...text, ...image].includes(m));
      setGm({ state: "ok", msg: `Key works. ${text.length} text and ${image.length} image models available.${missing.length ? ` Not in your list: ${missing.join(", ")}; pick from the menus below.` : ""}` });
    } catch (e) {
      setGm({ state: "error", msg: describe(e) });
    }
  };

  const save = () => {
    saveSettings(s);
    setSaved(true);
  };

  if (!ready) return <p className="muted">Loading settings…</p>;

  return (
    <form className="settings" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <section className="card">
        <h2>API keys</h2>
        <p className="muted">
          Slide Harness has no server of its own. Your keys stay in this browser and are sent only to OpenAI and Google, directly over HTTPS, when you run a step.
          You pay those providers for what you use.
        </p>

        <div className="key-field">
          <label className="field">
            <span><span className="role-dot gpt" />OpenAI API key (editor role)</span>
            <input type={show ? "text" : "password"} autoComplete="off" spellCheck={false} value={s.openaiKey} placeholder="sk-..." onChange={(e) => set("openaiKey", e.target.value)} />
          </label>
          <button type="button" className="btn sm" disabled={!s.openaiKey.trim() || oa.state === "checking"} onClick={checkOpenAI}>{oa.state === "checking" ? "Checking…" : "Test and load models"}</button>
          {oa.msg && <p className={`check-msg ${oa.state}`}>{oa.msg}</p>}
          <p className="muted small">Create one at platform.openai.com under API keys.</p>
        </div>

        <div className="key-field">
          <label className="field">
            <span><span className="role-dot gemini" />Gemini API key (designer and illustrator roles)</span>
            <input type={show ? "text" : "password"} autoComplete="off" spellCheck={false} value={s.geminiKey} placeholder="AIza..." onChange={(e) => set("geminiKey", e.target.value)} />
          </label>
          <button type="button" className="btn sm" disabled={!s.geminiKey.trim() || gm.state === "checking"} onClick={checkGemini}>{gm.state === "checking" ? "Checking…" : "Test and load models"}</button>
          {gm.msg && <p className={`check-msg ${gm.state}`}>{gm.msg}</p>}
          <p className="muted small">Create one in Google AI Studio under Get API key. Image models need a key with billing enabled.</p>
        </div>

        <div className="btn-row">
          <label className="check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show keys</label>
          <label className="check"><input type="checkbox" checked={s.rememberKeys} onChange={(e) => set("rememberKeys", e.target.checked)} /> Remember keys on this device</label>
        </div>
        <p className="muted small">Turn off &quot;Remember&quot; on a shared computer: keys are then forgotten when you close the tab.</p>
      </section>

      <section className="card">
        <h2>Models</h2>
        <p className="muted">Model names change often. Press &quot;Test and load models&quot; above to fill these menus with the models your key can use. You can also type a model ID.</p>
        <div className="grid2">
          <label className="field">
            <span><span className="role-dot gpt" />Editor model (OpenAI)</span>
            <input list="oa-models" value={s.openaiModel} onChange={(e) => set("openaiModel", e.target.value.trim())} />
            <datalist id="oa-models">{oaModels.map((m) => <option key={m} value={m} />)}</datalist>
          </label>
          <label className="field">
            <span>Reasoning effort</span>
            <select value={s.openaiEffort} onChange={(e) => set("openaiEffort", e.target.value as Settings["openaiEffort"])}>
              <option value="none">None (fastest; not every model allows it)</option>
              <option value="low">Low (recommended)</option>
              <option value="medium">Medium</option>
              <option value="high">High (slow)</option>
            </select>
          </label>
          <label className="field">
            <span><span className="role-dot gemini" />Designer model (Gemini text)</span>
            <input list="gm-text" value={s.geminiTextModel} onChange={(e) => set("geminiTextModel", e.target.value.trim())} />
            <datalist id="gm-text">{gmText.map((m) => <option key={m} value={m} />)}</datalist>
          </label>
          <label className="field">
            <span><span className="role-dot gemini" />Illustrator model (Gemini image)</span>
            <input list="gm-image" value={s.geminiImageModel} onChange={(e) => set("geminiImageModel", e.target.value.trim())} />
            <datalist id="gm-image">{gmImage.map((m) => <option key={m} value={m} />)}</datalist>
          </label>
          <label className="field">
            <span>Picture resolution</span>
            <select value={s.imageSize} onChange={(e) => set("imageSize", e.target.value as Settings["imageSize"])}>
              <option value="1K">1K (faster, cheaper)</option>
              <option value="2K">2K (sharper on large screens)</option>
            </select>
          </label>
          <label className="field check-field">
            <span>Pictures</span>
            <label className="check"><input type="checkbox" checked={s.generateImages} onChange={(e) => set("generateImages", e.target.checked)} /> Generate a picture for each slide</label>
          </label>
        </div>
      </section>

      <section className="card">
        <h2>Defaults for new decks</h2>
        <div className="grid2">
          <label className="field">
            <span>Audience</span>
            <select value={s.audience} onChange={(e) => set("audience", e.target.value as Settings["audience"])}>
              <option value="mixed">Mixed</option>
              <option value="developers">Developers new to the project</option>
              <option value="non-technical">Non-technical</option>
            </select>
          </label>
          <label className="field">
            <span>Slide language</span>
            <select value={s.language} onChange={(e) => set("language", e.target.value as Settings["language"])}>
              <option value="auto">Same as the document</option>
              <option value="en">English</option>
              <option value="ko">Korean</option>
            </select>
          </label>
        </div>
      </section>

      <div className="btn-row sticky-save">
        <button className="btn primary">Save settings</button>
        <button type="button" className="btn ghost danger" onClick={() => { if (confirm("Remove both API keys from this browser?")) { clearKeys(); setS((x) => ({ ...x, openaiKey: "", geminiKey: "" })); } }}>Remove keys</button>
        {saved && <span className="ok">Saved.</span>}
      </div>
    </form>
  );
}
