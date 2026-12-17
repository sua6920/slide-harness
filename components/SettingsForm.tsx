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
      setOa({ state: "ok", msg: `키가 정상입니다. 쓸 수 있는 대화 모델 ${models.length}개.${has ? "" : ` "${s.openaiModel}"은(는) 목록에 없으니 아래에서 골라 주세요.`}` });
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
      setGm({ state: "ok", msg: `키가 정상입니다. 텍스트 모델 ${text.length}개, 이미지 모델 ${image.length}개를 쓸 수 있습니다.${missing.length ? ` 목록에 없는 모델: ${missing.join(", ")}. 아래 메뉴에서 골라 주세요.` : ""}` });
    } catch (e) {
      setGm({ state: "error", msg: describe(e) });
    }
  };

  const save = () => {
    saveSettings(s);
    setSaved(true);
  };

  if (!ready) return <p className="muted">설정을 불러오는 중…</p>;

  return (
    <form className="settings" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <section className="card">
        <h2>API 키</h2>
        <p className="muted">
          Slide Harness에는 자체 서버가 없습니다. 키는 이 브라우저에만 저장되고, 단계를 실행할 때 HTTPS로 OpenAI와 Google에만 직접 전송됩니다.
          사용한 만큼의 요금은 각 서비스에 내 키로 청구됩니다.
        </p>

        <div className="key-field">
          <label className="field">
            <span><span className="role-dot gpt" />OpenAI API 키 (편집자 역할)</span>
            <input type={show ? "text" : "password"} autoComplete="off" spellCheck={false} value={s.openaiKey} placeholder="sk-..." onChange={(e) => set("openaiKey", e.target.value)} />
          </label>
          <button type="button" className="btn sm" disabled={!s.openaiKey.trim() || oa.state === "checking"} onClick={checkOpenAI}>{oa.state === "checking" ? "확인 중…" : "연결 확인 및 모델 불러오기"}</button>
          {oa.msg && <p className={`check-msg ${oa.state}`}>{oa.msg}</p>}
          <p className="muted small">platform.openai.com의 API keys 메뉴에서 만들 수 있습니다.</p>
        </div>

        <div className="key-field">
          <label className="field">
            <span><span className="role-dot gemini" />Gemini API 키 (디자이너 · 일러스트레이터 역할)</span>
            <input type={show ? "text" : "password"} autoComplete="off" spellCheck={false} value={s.geminiKey} placeholder="AIza..." onChange={(e) => set("geminiKey", e.target.value)} />
          </label>
          <button type="button" className="btn sm" disabled={!s.geminiKey.trim() || gm.state === "checking"} onClick={checkGemini}>{gm.state === "checking" ? "확인 중…" : "연결 확인 및 모델 불러오기"}</button>
          {gm.msg && <p className={`check-msg ${gm.state}`}>{gm.msg}</p>}
          <p className="muted small">Google AI Studio의 Get API key에서 만들 수 있습니다. 이미지 모델은 결제가 켜진 키가 필요합니다.</p>
        </div>

        <div className="btn-row">
          <label className="check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> 키 보이기</label>
          <label className="check"><input type="checkbox" checked={s.rememberKeys} onChange={(e) => set("rememberKeys", e.target.checked)} /> 이 기기에 키 기억하기</label>
        </div>
        <p className="muted small">공용 컴퓨터에서는 &quot;기억하기&quot;를 끄세요. 그러면 탭을 닫을 때 키가 지워집니다.</p>
      </section>

      <section className="card">
        <h2>모델</h2>
        <p className="muted">모델 이름은 자주 바뀝니다. 위의 &quot;연결 확인 및 모델 불러오기&quot;를 누르면 내 키로 쓸 수 있는 모델이 메뉴에 채워집니다. 모델 ID를 직접 입력해도 됩니다.</p>
        <div className="grid2">
          <label className="field">
            <span><span className="role-dot gpt" />편집자 모델 (OpenAI)</span>
            <input list="oa-models" value={s.openaiModel} onChange={(e) => set("openaiModel", e.target.value.trim())} />
            <datalist id="oa-models">{oaModels.map((m) => <option key={m} value={m} />)}</datalist>
          </label>
          <label className="field">
            <span>추론 강도</span>
            <select value={s.openaiEffort} onChange={(e) => set("openaiEffort", e.target.value as Settings["openaiEffort"])}>
              <option value="none">없음 (가장 빠름, 일부 모델은 지원 안 함)</option>
              <option value="low">낮음 (권장)</option>
              <option value="medium">보통</option>
              <option value="high">높음 (느림)</option>
            </select>
          </label>
          <label className="field">
            <span><span className="role-dot gemini" />디자이너 모델 (Gemini 텍스트)</span>
            <input list="gm-text" value={s.geminiTextModel} onChange={(e) => set("geminiTextModel", e.target.value.trim())} />
            <datalist id="gm-text">{gmText.map((m) => <option key={m} value={m} />)}</datalist>
          </label>
          <label className="field">
            <span><span className="role-dot gemini" />일러스트레이터 모델 (Gemini 이미지)</span>
            <input list="gm-image" value={s.geminiImageModel} onChange={(e) => set("geminiImageModel", e.target.value.trim())} />
            <datalist id="gm-image">{gmImage.map((m) => <option key={m} value={m} />)}</datalist>
          </label>
          <label className="field">
            <span>그림 해상도</span>
            <select value={s.imageSize} onChange={(e) => set("imageSize", e.target.value as Settings["imageSize"])}>
              <option value="1K">1K (더 빠르고 저렴)</option>
              <option value="2K">2K (큰 화면에서 더 선명)</option>
            </select>
          </label>
          <label className="field check-field">
            <span>그림</span>
            <label className="check"><input type="checkbox" checked={s.generateImages} onChange={(e) => set("generateImages", e.target.checked)} /> 슬라이드마다 그림 생성</label>
          </label>
        </div>
      </section>

      <section className="card">
        <h2>새 발표 자료 기본값</h2>
        <div className="grid2">
          <label className="field">
            <span>청중</span>
            <select value={s.audience} onChange={(e) => set("audience", e.target.value as Settings["audience"])}>
              <option value="mixed">섞여 있음</option>
              <option value="developers">프로젝트를 처음 보는 개발자</option>
              <option value="non-technical">비전공자</option>
            </select>
          </label>
          <label className="field">
            <span>슬라이드 언어</span>
            <select value={s.language} onChange={(e) => set("language", e.target.value as Settings["language"])}>
              <option value="auto">문서와 같은 언어</option>
              <option value="en">영어</option>
              <option value="ko">한국어</option>
            </select>
          </label>
        </div>
      </section>

      <div className="btn-row sticky-save">
        <button className="btn primary">설정 저장</button>
        <button type="button" className="btn ghost danger" onClick={() => { if (confirm("이 브라우저에서 두 API 키를 모두 지울까요?")) { clearKeys(); setS((x) => ({ ...x, openaiKey: "", geminiKey: "" })); } }}>키 지우기</button>
        {saved && <span className="ok">저장했습니다.</span>}
      </div>
    </form>
  );
}
