// 먹거리·패션·가전/차·놀이/만화·유행어 보강 수집 (한국어 위키백과 + 위키데이터 + 커먼즈).
//   node scripts/harvest-living.mjs candidates   → 문서별 "출시·유행 연도 근거 문장"을 캐시 폴더의 candidates.json에 모은다.
//   node scripts/harvest-living.mjs merge        → 사람이 근거를 읽고 고른 수집/추가_선별.json 만 수집 파일·사진에 반영한다.
// 파서는 후보만 뽑는다. 연도는 반드시 선별 목록에 적힌 값만 쓴다(자동 추정 반영 없음).
// CACHE_DIR 환경변수로 API 응답 캐시 위치를 정한다. 상태줄(board.json)은 건드리지 않는다.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const ITEMS = path.resolve(here, "../src/items.json");
const PHOTOS = path.resolve(here, "../src/item-photos.json");
const PICKS = path.join(root, "수집", "추가_선별.json");
const CACHE = process.env.CACHE_DIR || path.join(os.tmpdir(), "archive-research-cache");
const KO = "https://ko.wikipedia.org/w/api.php";
const COMMONS = "https://commons.wikimedia.org/w/api.php";
const WIKIDATA = "https://www.wikidata.org/w/api.php";
const UA = "archive-research-bot/1.0";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const norm = (s) => String(s).toLowerCase().replace(/\s*\(.*?\)\s*/g, "").replace(/[\s·\-_.,!?'"‘’“”:〈〉《》『』「」&]/g, "");
export const urlKey = (u) => { try { return decodeURIComponent(u).replace(/_/g, " ").replace(/^https?:\/\//, ""); } catch { return u; } };

// ── 예의 바른 API 호출: 직렬, 1.1초 간격, 429는 Retry-After 준수, 응답 캐시 ──
let last = 0;
export async function api(base, params) {
  const url = `${base}?${new URLSearchParams({ format: "json", formatversion: "2", maxlag: "5", ...params })}`;
  fs.mkdirSync(CACHE, { recursive: true });
  const file = path.join(CACHE, crypto.createHash("sha1").update(url).digest("hex") + ".json");
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  for (let i = 1; i <= 8; i++) {
    const wait = last + 1100 - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(40000) });
      if (r.status === 429 || r.status >= 500) { await sleep((+r.headers.get("retry-after") || 5 * i) * 1000); continue; }
      const d = await r.json();
      if (d.error?.code === "maxlag") { await sleep(5000); continue; }
      if (d.error) throw new Error(JSON.stringify(d.error));
      fs.writeFileSync(file, JSON.stringify(d));
      return d;
    } catch (e) { console.error(String(e).slice(0, 160)); await sleep(3000 * i); }
  }
  throw new Error("API 실패: " + url);
}

async function members(cat) {
  const out = []; let cont = {};
  do {
    const d = await api(KO, { action: "query", list: "categorymembers", cmtitle: "분류:" + cat, cmnamespace: "0", cmlimit: "500", ...cont });
    out.push(...(d.query?.categorymembers ?? []).map((m) => m.title));
    cont = d.continue ?? null;
  } while (cont);
  return out;
}

// 20개씩 본문(위키텍스트)·첫 문장·대표 사진(자유 이용)·위키데이터 ID
export async function pages(titles) {
  const res = [];
  for (let i = 0; i < titles.length; i += 20) {
    const base = {
      action: "query", titles: titles.slice(i, i + 20).join("|"), redirects: "1",
      prop: "revisions|extracts|pageimages|info|pageprops", rvprop: "content", rvslots: "main",
      exintro: "1", explaintext: "1", exsentences: "2", exlimit: "20",
      piprop: "thumbnail|name", pithumbsize: "800", pilicense: "free", pilimit: "20", inprop: "url", ppprop: "wikibase_item|disambiguation",
    };
    const merged = new Map(); let cont = {}; let redirects = [];
    do {
      const d = await api(KO, { ...base, ...cont });
      redirects = redirects.concat(d.query?.redirects ?? []);
      for (const p of d.query?.pages ?? []) merged.set(p.title, { ...merged.get(p.title), ...p });
      cont = d.continue ?? null;
    } while (cont);
    for (const p of merged.values()) {
      if (p.missing || p.pageprops?.disambiguation !== undefined) continue;
      p.redirectedFrom = redirects.filter((r) => r.to === p.title).map((r) => r.from);
      res.push(p);
    }
  }
  return res;
}

export function plain(wikitext) {
  let t = wikitext.replace(/<!--[\s\S]*?-->/g, "").replace(/<ref[^>]*\/>/g, "").replace(/<ref[\s\S]*?<\/ref>/g, "");
  for (let i = 0; i < 6; i++) t = t.replace(/\{\{[^{}]*\}\}/g, "").replace(/\{\|[^{}]*?\|\}/g, "");
  t = t.replace(/\[\[(?:파일|File|분류|Category|그림)\s*:(?:\[\[[^\]]*\]\]|[^\]])*\]\]/gi, "");
  t = t.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/\[https?:\S+\s*([^\]]*)\]/g, "$1");
  return t.replace(/'{2,}/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/[ \t]+/g, " ");
}
const YEAR = /(19[4-9]\d|20[0-2]\d)\s*년/;
const VERB = /출시|발매|생산|시판|판매|발표|개발|선보|등장|창간|연재|유행|탄생|처음|나왔|나온|공개|도입|만들|시작|인기/;
function evidence(wikitext) {
  const box = [...wikitext.matchAll(/^\s*\|\s*([^=\n|{}]{1,20}?)\s*=\s*([^\n]*)$/gm)]
    .filter((m) => /출시|발매|생산|발표|시작|창간|연재|기간|출범|판매|launch|production|introduced|release|first/i.test(m[1]) && /(19|20)\d\d/.test(m[2]))
    .slice(0, 3).map((m) => `${m[1]}=${plain(m[2]).trim().slice(0, 60) || m[2].slice(0, 60)}`);
  const sents = plain(wikitext).split(/\n+|(?<=다\.)\s*/).map((s) => s.replace(/^[=*#:;\s]+|[=\s]+$/g, "").trim()).filter((s) => s.length > 8);
  const hits = sents.filter((s) => YEAR.test(s) && VERB.test(s));
  return { box, hits: hits.slice(0, 4).map((s) => (s.length > 190 ? s.slice(0, 190) + "…" : s)), lead: sents[0]?.slice(0, 160) ?? "" };
}

// 대상: [분야, 분류 목록, 직접 지정한 문서]
const TARGETS = JSON.parse(fs.readFileSync(path.join(root, "수집", "추가_대상.json"), "utf8"));

async function candidates() {
  const items = JSON.parse(fs.readFileSync(ITEMS, "utf8"));
  const usedUrl = new Set(items.flatMap((x) => x.sources.map((s) => urlKey(s.url))));
  const out = []; const seen = new Set();
  for (const [group, spec] of Object.entries(TARGETS)) {
    const titles = new Set(spec.titles ?? []);
    for (const c of spec.categories ?? []) (await members(c)).forEach((t) => titles.add(t));
    const skip = spec.skip ? new RegExp(spec.skip) : null;
    let list = (await pages([...titles].filter((t) => !t.includes(":") && !(skip && skip.test(t)))));
    if (spec.top) list = list.sort((a, b) => (b.length || 0) - (a.length || 0)).slice(0, spec.top);
    for (const p of list) {
      if (seen.has(p.title)) continue;
      seen.add(p.title);
      const text = p.revisions?.[0]?.slots?.main?.content ?? "";
      const n = norm(p.title);
      const dup = usedUrl.has(urlKey(p.fullurl)) ? "url" : items.find((x) => x.cat === spec.cat && n.length >= 2 && norm(x.title).includes(n))?.title;
      out.push({ group, cat: spec.cat, title: p.title, url: p.fullurl, length: p.length, dup: dup || null, image: p.pageimage || null, qid: p.pageprops?.wikibase_item || null, ...evidence(text) });
    }
    console.log(`${group}: ${titles.size} → ${list.length}`);
  }
  fs.writeFileSync(path.join(CACHE, "candidates.json"), JSON.stringify(out, null, 1));
  console.log(`후보 ${out.length} (중복 의심 ${out.filter((x) => x.dup).length}) → ${path.join(CACHE, "candidates.json")}`);
}

// ── 사진: 커먼즈 라이선스를 파일마다 확인. CC0·PD·CC BY·CC BY-SA·공공누리 1유형만 ──
export const okLicense = (l) => /^(CC0|Public domain|PD\b|CC[ -]BY([ -]SA)?[ -]?\d|CC BY(-SA)?$|KOGL Type 1)/i.test(l) && !/\b(NC|ND)\b/i.test(l);
const strip = (s = "") => String(s).replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
export async function commonsInfo(names) {
  const map = new Map();
  for (let i = 0; i < names.length; i += 40) {
    const batch = names.slice(i, i + 40);
    const d = await api(COMMONS, { action: "query", titles: batch.map((n) => "File:" + n).join("|"), prop: "imageinfo", iiprop: "url|extmetadata|mime", iiurlwidth: "960" });
    const back = new Map((d.query?.normalized ?? []).map((x) => [x.to, x.from]));
    for (const p of d.query?.pages ?? []) {
      const ii = p.imageinfo?.[0];
      if (!ii || !/^image\/(jpeg|png|webp|tiff|gif)/.test(ii.mime)) continue;
      const m = ii.extmetadata ?? {};
      const license = strip(m.LicenseShortName?.value);
      if (!okLicense(license)) continue;
      const name = (back.get(p.title) ?? p.title).replace(/^File:/, "");
      map.set(name.replace(/_/g, " "), {
        title: p.title.replace(/^File:/, "").replace(/\.[A-Za-z]+$/, ""),
        thumb: ii.thumburl || ii.url, page: ii.descriptionurl,
        artist: strip(m.Artist?.value).slice(0, 80) || "작가 미상", license,
      });
    }
  }
  return map;
}
export async function wikidataImages(qids) {
  const map = new Map();
  for (let i = 0; i < qids.length; i += 50) {
    const d = await api(WIKIDATA, { action: "wbgetentities", ids: qids.slice(i, i + 50).join("|"), props: "claims" });
    for (const [q, e] of Object.entries(d.entities ?? {})) {
      const f = e.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
      if (f) map.set(q, f);
    }
  }
  return map;
}

// 선별 항목: { cat, year, month, title, wiki?(문서명), summary?, source?({url,name,license}), photo?(커먼즈 파일명 | false), confidence?, force?(중복 의심 무시) }
// 사진만 붙이기: { photoFor: "연도|제목"(기존 항목), wiki, photo? }
// 다시 실행하면 이 스크립트가 넣었던 행·사진을 먼저 지우고 선별 목록 그대로 다시 만든다. DRY=1 이면 파일을 쓰지 않는다.
const TAG = "living-20261204";
export function findDup(existing, x) {
  const n = norm(x.title);
  return existing.find((a) => {
    const e = norm(a.title);
    return e === n || (n.length >= 3 && Math.abs(a.year - x.year) <= 5 && (e.includes(n) || (e.length >= 4 && n.includes(e))));
  });
}
async function merge() {
  const picks = JSON.parse(fs.readFileSync(PICKS, "utf8"));
  const photos = JSON.parse(fs.readFileSync(PHOTOS, "utf8"));
  const dir = path.join(root, "수집");
  const files = new Map(fs.readdirSync(dir).filter((f) => /^텍스트_\d{4}s\.json$/.test(f)).map((f) => [path.join(dir, f), JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))]));
  const changed = new Set();
  for (const [f, arr] of files) {
    const kept = arr.filter((a) => a.collected_by !== TAG);
    if (kept.length === arr.length) continue;
    for (const a of arr) if (a.collected_by === TAG) delete photos[`${a.year}|${a.title}`];
    files.set(f, kept); changed.add(f);
  }
  for (const x of picks) if (x.photoFor) delete photos[x.photoFor];
  const existing = [...files.values()].flat().filter((a) => a.year && a.title && (a.sources || []).some((s) => s.url));

  const info = new Map((await pages([...new Set(picks.map((x) => x.wiki).filter(Boolean))])).flatMap((p) => [p.title, ...p.redirectedFrom].map((t) => [t, p])));
  const wd = await wikidataImages([...new Set(picks.map((x) => info.get(x.wiki)?.pageprops?.wikibase_item).filter(Boolean))]);
  const fileFor = (x) => {
    if (x.photo === false) return null;
    if (x.photo) return x.photo.replace(/_/g, " ");
    const p = info.get(x.wiki);
    return (p?.pageimage ?? wd.get(p?.pageprops?.wikibase_item))?.replace(/_/g, " ") ?? null;
  };
  const pinfo = await commonsInfo([...new Set(picks.map(fileFor).filter(Boolean))]);
  const rows = []; let photoAdded = 0; const skipped = [];
  const addPhoto = (key, x, via) => {
    const ph = pinfo.get(fileFor(x));
    if (ph && !photos[key]) { photos[key] = { ...ph, via }; photoAdded++; }
  };
  for (const x of picks) {
    const p = x.wiki ? info.get(x.wiki) : null;
    if (x.wiki && !p) { skipped.push(`${x.title ?? x.photoFor}: 문서 없음`); continue; }
    if (x.photoFor) { addPhoto(x.photoFor, x, p?.fullurl ?? x.source.url); continue; }
    const dup = findDup(rows, x) || (!x.force && findDup(existing, x));
    if (dup) { skipped.push(`${x.year} ${x.title} ~ 이미 있음: ${dup.year} ${dup.title}`); continue; }
    let summary = x.summary || (p.extract || "").replace(/\(\s*[,;]?\s*\)/g, "").replace(/\s+/g, " ").trim();
    if (summary.length > 180) summary = summary.slice(0, 178) + "…";
    const row = {
      year: x.year, month: x.month ?? null, date_precision: x.month ? "month" : "year", category: x.cat, title: x.title, summary,
      sources: [x.source ?? { url: p.fullurl, name: `위키백과: ${p.title}`, license: "CC BY-SA 4.0" }, ...(x.more ?? [])],
      confidence: x.confidence ?? "high", collected_by: TAG, wiki_checked: Boolean(p),
    };
    rows.push(row);
    const f = path.join(dir, `텍스트_${Math.floor(x.year / 10) * 10}s.json`);
    files.get(f).push(row); changed.add(f);
    addPhoto(`${x.year}|${x.title}`, x, row.sources[0].url);
  }
  console.log(`선별 ${picks.length} · 새 항목 ${rows.length} · 새 사진 ${photoAdded} · 건너뜀 ${skipped.length}`);
  if (skipped.length) console.log(skipped.join("\n"));
  if (process.env.DRY) {
    fs.writeFileSync(path.join(CACHE, "dry.json"), JSON.stringify({ rows, photos: Object.fromEntries(Object.entries(photos).filter(([k]) => rows.some((r) => `${r.year}|${r.title}` === k) || picks.some((x) => x.photoFor === k))) }, null, 1));
    return;
  }
  for (const f of changed) {
    const arr = files.get(f).sort((a, b) => a.year - b.year || (a.month ?? 99) - (b.month ?? 99));
    fs.writeFileSync(f, JSON.stringify(arr, null, 2), "utf8");
  }
  if (!process.env.SKIP_PHOTOS) fs.writeFileSync(PHOTOS, JSON.stringify(photos, null, 2), "utf8");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2];
  if (mode === "candidates") await candidates();
  else if (mode === "merge") await merge();
  else console.log("사용법: node scripts/harvest-living.mjs candidates|merge");
}
