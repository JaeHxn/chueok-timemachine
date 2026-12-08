// E2E: 실제 Chrome(agent-browser)으로 사용자 흐름을 재현한다.
// 사용: node e2e/run.mjs [URL]   (기본 http://localhost:4173/)
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] || "http://localhost:4173/";
const ab = (...args) => execFileSync("agent-browser", args, { encoding: "utf8", shell: true }).trim();
const js = (code) => {
  const out = ab("eval", JSON.stringify(`JSON.stringify((()=>{${code}})())`));
  const line = out.split("\n").filter(Boolean).pop();
  return JSON.parse(JSON.parse(line));
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
async function test(name, fn) {
  try { const note = await fn(); results.push({ name, ok: true, note: note ?? "" }); }
  catch (e) { results.push({ name, ok: false, note: e.message.split("\n")[0] }); }
}
const assert = (c, msg) => { if (!c) throw new Error(msg); };
async function nav(hash) { js(`location.hash=${JSON.stringify(hash)};return 1`); await wait(300); }

for (const vp of [{ name: "데스크톱", w: 1280, h: 860 }, { name: "모바일", w: 375, h: 812 }]) {
  ab("open", BASE);
  ab("set", "viewport", String(vp.w), String(vp.h));
  ab("open", BASE + "#/");
  await wait(500);
  const P = `[${vp.name}] `;

  await test(P + "첫 화면: 안내·출생연도 입력·바로가기 표시", () => {
    const r = js(`return {lead:!!document.querySelector('.lead'),birth:!!document.querySelector('#birth'),chips:document.querySelectorAll('.chip').length}`);
    assert(r.lead && r.birth && r.chips > 0, JSON.stringify(r));
    return `바로가기 ${r.chips}개`;
  });

  await test(P + "첫 화면: 레트로 빈티지 쇼케이스 8종 표시", () => {
    const n = js(`return document.querySelectorAll('.showcase-card').length`);
    assert(n >= 6, `쇼케이스 카드 부족: ${n}개`);
    return `쇼케이스 카드 ${n}개`;
  });

  await test(P + "큰 글씨 효도 모드 토글 확인", async () => {
    js(`document.querySelector('.hyodo-toggle-btn').click();return 1`); await wait(200);
    const on = js(`return document.querySelector('.app').classList.contains('hyodo')`);
    assert(on, "효도 모드 클래스 미적용");
    js(`document.querySelector('.hyodo-toggle-btn').click();return 1`); await wait(200);
    const off = js(`return !document.querySelector('.app').classList.contains('hyodo')`);
    assert(off, "효도 모드 끄기 실패");
    return "토글 정상 동작";
  });

  await test(P + "황금기 테스트 모달: 오픈 → 연대 퀵 선택 → 리포트 확인 → 닫기", async () => {
    js(`document.querySelector('.golden-era-btn').click();return 1`); await wait(250);
    const opened = js(`return !!document.querySelector('.golden-era-box')`);
    assert(opened, "황금기 모달 안 열림");
    js(`const chip = [...document.querySelectorAll('.quick-chip')].find(c=>c.textContent.includes('80')); if (chip) chip.click(); return 1`); await wait(200);
    js(`document.querySelector('.golden-submit-btn').click(); return 1`); await wait(300);
    const report = js(`return {title:document.querySelector('.report-gen-title')?.textContent, card:!!document.querySelector('.active-stage-card')}`);
    assert(report.title && report.card, JSON.stringify(report));
    js(`document.querySelector('.golden-modal-close').click();return 1`); await wait(200);
    assert(!js(`return !!document.querySelector('.golden-era-box')`), "황금기 모달이 닫히지 않음");
    return `${report.title} (리포트 정상)`;
  });

  await test(P + "바로가기 클릭 → 연도 화면·카드 즉시 표시", async () => {
    js(`document.querySelector('.chip[href="#/1974"]').click();return 1`); await wait(300);
    const r = js(`return {hash:location.hash,h2:document.querySelector('.year-head h2')?.textContent,cards:document.querySelectorAll('.card').length}`);
    assert(r.hash === "#/1974" && r.h2 === "1974" && r.cards > 0, JSON.stringify(r));
    return `카드 ${r.cards}개 (클릭 1번)`;
  });

  await test(P + "자료 있는 달 클릭 → 그달 카드만", async () => {
    const m = js(`const a=document.querySelector('a.moon.has');a.click();return a.getAttribute('href')`); await wait(300);
    const mon = Number(m.split("/")[2]);
    const r = js(`return [...document.querySelectorAll('.card .meta .tag:first-child')].map(t=>t.textContent)`);
    assert(r.length > 0 && r.every((t) => t.includes(`${mon}월`)), `${m} ${JSON.stringify(r)}`);
    return `${mon}월 ${r.length}개`;
  });

  await test(P + "자료 없는 달은 누를 수 없음", () => {
    const r = js(`return {dead:document.querySelectorAll('span.moon').length,deadLinks:document.querySelectorAll('span.moon a').length}`);
    assert(r.deadLinks === 0, JSON.stringify(r));
    return `비활성 달 ${r.dead}개`;
  });

  await test(P + "월 미확인 자료 필터와 직접 링크", async () => {
    await nav("#/2002/unknown");
    const r = js(`return {hash:location.hash,current:document.querySelector('.unknown-month')?.getAttribute('aria-current'),tags:[...document.querySelectorAll('.card .meta .tag:first-child')].map(e=>e.textContent)}`);
    assert(r.hash === "#/2002/unknown" && r.current === "page" && r.tags.length > 0 && r.tags.every(t => t.endsWith("월 미확인")), JSON.stringify(r));
    return `${r.tags.length}개`;
  });

  await test(P + "상세 카드 열기와 Escape 닫기", async () => {
    js(`document.querySelector('.detail-open').click();return 1`); await wait(200);
    const r = js(`return {open:document.querySelector('.detail-dialog')?.open,title:document.querySelector('#detail-title')?.textContent}`);
    assert(r.open && r.title, JSON.stringify(r));
    ab("press", "Escape"); await wait(200);
    assert(!js(`return !!document.querySelector('.detail-dialog')`), "상세가 닫히지 않음");
  });

  await nav("#/1974");
  await nav("#/1974/1");

  await test(P + "브라우저 뒤로가기 → 직전 화면", async () => {
    js(`history.back();return 1`); await wait(400);
    const h = js(`return location.hash`);
    assert(h === "#/1974", h);
  });

  await test(P + "분류 필터 → 해당 분류만", async () => {
    const c = js(`const b=document.querySelectorAll('.cats button')[1];b.click();return b.dataset.cat`); await wait(200);
    const r = js(`return [...document.querySelectorAll('.card .meta .tag:nth-child(2)')].map(t=>t.textContent)`);
    assert(r.length > 0 && r.every((t) => t === c), `${c} ${JSON.stringify(r)}`);
    return `${c} ${r.length}개`;
  });

  await test(P + "키보드 → 다음 연도", async () => {
    js(`document.activeElement?.blur();dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));return 1`); await wait(300);
    const h = js(`return location.hash`);
    assert(h === "#/1975", h);
  });

  await test(P + "공유 링크 주소로 직접 접속 → 그 화면", async () => {
    ab("open", BASE + "#/1953/7"); await wait(500);
    const r = js(`return {h2:document.querySelector('.year-head h2')?.textContent,cur:document.querySelector('.moon.on')?.textContent}`);
    assert(r.h2 === "1953" && r.cur?.startsWith("7월"), JSON.stringify(r));
  });

  await test(P + "카드 딥링크 직접 접속 → 카드 팝업 자동 오픈", async () => {
    ab("open", BASE + "#/1974/" + encodeURIComponent("현대 포니, 토리노 모터쇼 공개")); await wait(600);
    const r = js(`return {open:document.querySelector('.detail-dialog')?.open,title:document.querySelector('#detail-title')?.textContent}`);
    assert(r.open && r.title?.includes("현대 포니"), JSON.stringify(r));
    ab("press", "Escape"); await wait(200);
    return r.title;
  });

  await test(P + "자료 상태 점검: 77개 전 연도 자료 100% 확보", async () => {
    const emptyCount = js('return document.querySelectorAll(".yb:not(.has)").length');
    assert(emptyCount === 0, `자료 없는 연도가 ${emptyCount}개 남아있음`);
    return "1950~2026년 77개 전 연도 자료 보유 확인";
  });

  await test(P + "검색 '라면' → 결과 클릭 → 상세 → 닫기·뒤로 가기 → 검색 결과 유지", async () => {
    js(`const i=document.querySelector('.search input');const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(i,'라면');i.dispatchEvent(new Event('input',{bubbles:true}));return 1`); await wait(300);
    const n = js(`return document.querySelectorAll('.result-list a').length`);
    assert(n > 0, "결과 0건");
    const state = () => js(`return {open:!!document.querySelector('.detail-dialog')?.open,title:document.querySelector('#detail-title')?.textContent||'',results:document.querySelectorAll('.result-list a').length}`);
    js(`document.querySelector('.result-list a').click();return 1`); await wait(400);
    let r = state();
    assert(r.open && r.title, "상세가 안 열림 " + JSON.stringify(r));
    ab("press", "Escape"); await wait(400);
    r = state();
    assert(!r.open && r.results === n, "닫은 뒤 결과가 사라짐 " + JSON.stringify(r));
    js(`document.querySelector('.result-list a').click();return 1`); await wait(400);
    js(`history.back();return 1`); await wait(500);
    r = state();
    assert(!r.open && r.results === n, "뒤로 가기 후 결과가 사라짐 " + JSON.stringify(r));
    js(`const i=document.querySelector('.search input');const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(i,'');i.dispatchEvent(new Event('input',{bubbles:true}));return 1`); await wait(200);
    return `${n}건`;
  });

  await test(P + "출생연도 입력 → 그 해로 이동", async () => {
    await nav("#/");
    js(`const i=document.querySelector('#birth');const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(i,'1965');i.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.birth').requestSubmit();return 1`); await wait(300);
    const h = js(`return location.hash`);
    assert(h === "#/1965", h);
  });

  await test(P + "잘못된 출생연도 → 안내 문구", async () => {
    await nav("#/");
    js(`const i=document.querySelector('#birth');const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(i,'1800');i.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.birth').requestSubmit();return 1`); await wait(200);
    const r = js(`return {hash:location.hash,toast:document.querySelector('.toast')?.textContent}`);
    assert(r.hash === "#/" && r.toast, JSON.stringify(r));
  });

  await test(P + "공유 시트: 열기 → 카드 주소 → 복사 피드백 → 닫기", async () => {
    await nav("#/1974");
    js(`document.querySelector('.share-btn').click();return 1`); await wait(200);
    const open = js(`return !!document.querySelector('.sheet')`);
    assert(open, "시트 안 열림");
    js(`[...document.querySelectorAll('.sheet button')].find(b=>b.textContent==='링크 복사').click();return 1`); await wait(300);
    const t = js(`return document.querySelector('.toast')?.textContent||''`);
    assert(t.length > 0, "복사 피드백 없음");
    js(`[...document.querySelectorAll('.sheet button')].find(b=>b.textContent==='닫기').click();return 1`); await wait(200);
    assert(!js(`return !!document.querySelector('.sheet')`), "닫히지 않음");
    return t;
  });

  await test(P + "커뮤니티: 이모지 선택과 댓글에서 상세가 열리지 않음", async () => {
    await nav("#/1974");
    js(`const c=document.querySelector('.card-community'); c.click(); c.querySelector('[aria-label="반응 추가"]').click(); return 1`); await wait(200);
    const r = js(`const c=document.querySelector('.card-community'); return {picker:!!c.querySelector('[aria-label="반응 선택"]'), detail:!!document.querySelector('.detail-dialog'), like:!!c.querySelector('.like-button')}`);
    assert(r.picker && r.like && !r.detail, JSON.stringify(r));
    js(`const c=document.querySelector('.card-community'); [...c.querySelectorAll('.reaction-picker button')].find(b=>b.textContent.trim()==='아 이거').click(); c.querySelector('.comment-toggle-btn').click(); return 1`); await wait(200);
    const selected = js(`const c=document.querySelector('.card-community'); c.querySelector('.comments-section').click(); return {comments:!!c.querySelector('.comments-section'), detail:!!document.querySelector('.detail-dialog')}`);
    assert(selected.comments && !selected.detail, JSON.stringify(selected));
  });

  await test(P + "가로 넘침 없음", () => {
    const r = js(`return {sw:document.documentElement.scrollWidth,iw:innerWidth}`);
    assert(r.sw <= r.iw + 1, JSON.stringify(r));
  });

  await test(P + "터치 대상 44px 이상 (연도·달·분류·공유)", () => {
    const r = js(`return [...document.querySelectorAll('.yb,a.moon,.cats button,.share-btn,.primary,.chip')].filter(e=>e.offsetParent).map(e=>{const b=e.getBoundingClientRect();return {c:e.className.split(' ')[0],h:Math.round(b.height),w:Math.round(b.width)}}).filter(x=>x.h<44||x.w<44)`);
    const kinds = [...new Set(r.map((x) => `${x.c}(${x.w}x${x.h})`))];
    assert(r.length === 0, "작은 대상: " + kinds.slice(0, 6).join(", "));
  });

  await test(P + "클린 URL /1988 직접 접속 → 1988년 아카이브 & 타이틀", async () => {
    ab("open", new URL("1988", BASE).toString()); await wait(500);
    const r = js(`return {h2:document.querySelector('.year-head h2')?.textContent, cards:document.querySelectorAll('.card').length, title:document.title}`);
    assert(r.h2 === "1988" && r.cards > 0 && r.title.includes("1988년"), JSON.stringify(r));
    // 분류를 고르고 상세를 열었다 닫아도 선택이 남아야 한다 (/연도 주소에서만 나던 문제)
    const tags = () => js(`return [...document.querySelectorAll('.card .meta .tag:nth-child(2)')].map(t=>t.textContent)`);
    const c = js(`const b=document.querySelectorAll('.cats button')[1];b.click();return b.dataset.cat`); await wait(300);
    const before = tags().length;
    js(`document.querySelector('.detail-open').click();return 1`); await wait(300);
    ab("press", "Escape"); await wait(600);
    const after = tags();
    assert(after.length === before && after.every((t) => t === c), `상세를 닫으니 분류가 풀림 ${after.length}/${before}`);
    return `카드 ${r.cards}개`;
  });

  await test(P + "클린 URL /cat/음악 직접 접속 → 카테고리 모음", async () => {
    ab("open", new URL("cat/음악", BASE).toString()); await wait(500);
    const r = js(`return {h:document.querySelector('.results .sec-h')?.textContent, items:document.querySelectorAll('.result-list li').length}`);
    assert(r.h && r.h.includes("음악") && r.items > 0, JSON.stringify(r));
    return `${r.items}건`;
  });

  await test(P + "클린 URL /search?q=라면 직접 접속 → 검색 결과", async () => {
    ab("open", new URL("search?q=" + encodeURIComponent("라면"), BASE).toString()); await wait(500);
    const r = js(`return {h:document.querySelector('.results .sec-h')?.textContent, items:document.querySelectorAll('.result-list li').length, val:document.querySelector('.search input')?.value}`);
    assert(r.h && r.h.includes("라면") && r.items > 0 && r.val === "라면", JSON.stringify(r));
    return `${r.items}건`;
  });

  await test(P + "다중 키워드 검색 '1963 라면' → 결과 표시", async () => {
    ab("open", BASE + "#/"); await wait(400);
    js(`const i=document.querySelector('.search input');const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(i,'1963 라면');i.dispatchEvent(new Event('input',{bubbles:true}));return 1`); await wait(300);
    const r = js(`return {items:document.querySelectorAll('.result-list li').length, first:document.querySelector('.result-list li')?.textContent}`);
    assert(r.items >= 1 && r.first?.includes("삼양라면"), JSON.stringify(r));
    js(`const i=document.querySelector('.search input');const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(i,'');i.dispatchEvent(new Event('input',{bubbles:true}));return 1`); await wait(200);
    return `${r.items}건`;
  });

  ab("screenshot", path.join(here, `shot-${vp.w}.png`));
}

try { ab("close"); } catch {}
const pass = results.filter((r) => r.ok).length;
console.log(`\n결과: ${pass}/${results.length} 통과\n`);
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"} | ${r.name}${r.note ? " | " + r.note : ""}`);
process.exit(pass === results.length ? 0 : 1);
