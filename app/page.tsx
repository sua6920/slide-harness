import Link from "next/link";
import { LintDemo } from "@/components/LintDemo";

export default function Home() {
  return (
    <main>
      <section className="hero container">
        <p className="eyebrow">AI 발표 자료(PPT) 디자인 도구</p>
        <h1>
          개발 문서를
          <br />
          <em>디자이너가 만든 것 같은 PPT로.</em>
        </h1>
        <p className="lead">
          Slide Harness의 핵심은 슬라이드 디자인입니다. 코딩 AI가 만든 마크다운 파일을 올리면 Gemini가 발표 자료 전체의 테마, 슬라이드별 레이아웃, 같은 스타일의 그림을 디자인하고, GPT는 그 디자인에 맞게 짧고 완결된 문장을 준비합니다.
          텍스트 상자, 도형, 그림을 하나하나 레이어 단위로 고친 뒤 파워포인트나 구글 슬라이드로 내보내면 됩니다.
        </p>
        <div className="btn-row">
          <Link className="btn primary lg" href="/studio">스튜디오 열기</Link>
          <Link className="btn lg" href="/studio?sample=ko">샘플 파일로 해 보기</Link>
        </div>
        <p className="muted small">회원가입도 서버 저장도 없습니다. 내 OpenAI·Gemini 키를 넣어 쓰거나, 키 없이 무료 로컬 초안을 만들 수 있습니다.</p>
      </section>

      <section className="container band">
        <div className="two-col">
          <div>
            <p className="eyebrow">문제</p>
            <h2>코드는 훌륭한데, 슬라이드는 읽히지 않습니다</h2>
            <p>
              코딩 AI는 소프트웨어를 만들고 문서로 정리하는 일을 아주 잘합니다. 그런데 같은 AI에게 발표 자료를 맡기면 서식은 밋밋하고,
              문장은 슬래시와 화살표로 이어 붙여져 있고, 전문 용어 한 단어만 덩그러니 남거나 프로젝트 밖의 사람은 모르는 약어가 그대로 나옵니다.
            </p>
            <p>Slide Harness는 이것을 팀의 역할 분담 문제로 봅니다. 문서는 그대로 사실의 원본이 되고, 각 모델은 가장 잘하는 일 하나만 맡습니다.</p>
          </div>
          <div className="compare">
            <div className="compare-card before">
              <span className="tag">흔한 AI 슬라이드</span>
              <ul>
                <li>Auth: JWT + refresh rotation → httpOnly cookie</li>
                <li>메뉴 크롤러 → 매일 06:00 실행 → upsert</li>
                <li>p95 ↓ 40%</li>
              </ul>
            </div>
            <div className="compare-card after">
              <span className="tag">편집 단계를 거친 뒤</span>
              <ul>
                <li>로그인 토큰을 자동으로 새로 발급하고 페이지 스크립트가 읽을 수 없는 곳에 보관해서, 학생들이 안전하게 로그인 상태를 유지합니다.</li>
                <li>매일 아침 6시에 학교 홈페이지의 메뉴를 자동으로 가져와 저장합니다.</li>
                <li>가장 느린 5%의 페이지 로딩이 40% 빨라졌습니다.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="container">
        <p className="eyebrow">하네스 구조</p>
        <h2>네 가지 역할, 하나의 발표 자료</h2>
        <div className="roles">
          <article className="role claude">
            <span className="role-num">1</span>
            <h3>작성자</h3>
            <p className="role-who">코딩 AI (예: Claude)</p>
            <p>프로젝트를 만들고 개발 문서를 씁니다. 그 .md 파일을 그대로 올리면 됩니다.</p>
          </article>
          <article className="role gpt">
            <span className="role-num">2</span>
            <h3>편집자</h3>
            <p className="role-who">GPT</p>
            <p>파일은 먼저 제목 단위로 나뉩니다. GPT는 섹션마다 핵심 메시지를 고르고, 뒷받침 문장 2~4개를 완결된 문장으로 쓰고, 용어를 풀어 설명하며, 확인할 수 있게 원문 줄을 남깁니다.</p>
          </article>
          <article className="role gemini">
            <span className="role-num">3</span>
            <h3>디자이너 · 일러스트레이터 (핵심 역할)</h3>
            <p className="role-who">Gemini</p>
            <p>색 조합, 글꼴 짝, 그림 스타일을 하나로 정하고 슬라이드마다 레이아웃을 고르며, 글자가 없는 그림을 그립니다. 그래서 모든 글자는 계속 편집할 수 있습니다.</p>
          </article>
          <article className="role you">
            <span className="role-num">4</span>
            <h3>감독</h3>
            <p className="role-who">나</p>
            <p>어떤 레이어든 고칩니다. 직접 입력하거나, GPT에게 다시 쓰게 하거나, Gemini에게 그림의 개체 하나나 영역 하나만 바꾸게 하거나, 개체를 별도 레이어로 꺼낼 수 있습니다.</p>
          </article>
        </div>
      </section>

      <section className="container band">
        <div className="two-col">
          <div>
            <p className="eyebrow">키 없이 지금 바로 해 보세요</p>
            <h2>가독성 검사</h2>
            <p>
              편집자와 디자이너 사이에서 로컬 검사기가 모든 문장을 읽습니다. 미완성 문장, 기호 축약, 개조식 어미, 설명 없는 약어, 코드 이름을 찾아냅니다.
              걸린 문장은 GPT에게 한 번 더 고치게 하고, 그래도 남은 문제는 슬라이드 위에 표시해 줍니다.
            </p>
          </div>
          <LintDemo />
        </div>
      </section>

      <section className="container">
        <p className="eyebrow">레이어 단위 편집</p>
        <h2>전부 다시 만들지 않고 하나만 바꾸기</h2>
        <div className="features">
          <div className="feature"><h3>개체 하나 편집</h3><p>그림을 선택하고 바꿀 내용을 적으세요. 그 레이어만 Gemini에게 보내므로 제목이나 다른 그림은 그대로입니다.</p></div>
          <div className="feature"><h3>영역 하나 편집</h3><p>그림 위에 상자를 그리세요. 그 영역만 잘라서 고친 뒤 부드럽게 다시 합치므로 상자 밖 픽셀은 절대 바뀌지 않습니다.</p></div>
          <div className="feature"><h3>개체 꺼내기</h3><p>배경에 그려진 물건을 투명한 별도 레이어로 꺼내고, 빠진 자리는 자연스럽게 채웁니다.</p></div>
          <div className="feature"><h3>버전 기록</h3><p>그림을 고칠 때마다 이전 버전이 남습니다. 클릭해서 되돌리거나 Ctrl+Z로 어떤 변경이든 취소할 수 있습니다.</p></div>
          <div className="feature"><h3>진짜 텍스트, 진짜 내보내기</h3><p>글자를 그림에 굽지 않습니다. PPTX에는 편집 가능한 텍스트 상자, 분리된 그림 레이어, 발표자 노트가 그대로 들어갑니다.</p></div>
          <div className="feature"><h3>구글 슬라이드 호환</h3><p>모든 글꼴이 구글 폰트입니다. PPTX를 구글 드라이브에 올려 구글 슬라이드로 열면 팀원과 계속 편집할 수 있습니다.</p></div>
        </div>
        <div className="cta-row">
          <Link className="btn primary lg" href="/studio">발표 자료 만들기</Link>
          <Link className="btn lg" href="/guide">사용 안내 보기</Link>
        </div>
      </section>

      <footer className="footer container">
        <span>Slide Harness · 역할을 나눠 만드는 슬라이드 제작 도구</span>
        <span className="muted">키와 발표 자료는 내 브라우저에만 저장됩니다.</span>
      </footer>
    </main>
  );
}
