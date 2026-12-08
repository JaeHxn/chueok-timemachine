import { editorial } from "./editorial.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TabList, Tab } from "@astryxdesign/core/TabList";
import { useToast } from "@astryxdesign/core/Toast";
import { Sheet, Photo, Leaf } from "./ui.jsx";
import items from "./items.json";
import itemPhotos from "./item-photos.json";
import InstagramCardModal from "./InstagramCardModal.jsx";
import ShareButtons from "./ShareButtons.jsx";
import WritePostModal from "./WritePostModal.jsx";
import CardCommunity from "./CardCommunity.jsx";
import GoldenEraModal from "./GoldenEraModal.jsx";
import VisitorAnalytics from "./VisitorAnalytics.jsx";
import { dedupeResults } from "./lib/search.js";

const YEARS = Array.from({ length: 77 }, (_, i) => 1950 + i); // 1950~2026
const CATS = ["음악", "TV·영화", "먹거리", "패션", "놀이·문구", "가전·기술", "사건·생활상", "유행어·풍속"];
const ERAS = [
  { to: 1959, name: "전후 잿더미와 희망" },
  { to: 1969, name: "흑백 재건과 근대화" },
  { to: 1979, name: "청년 문화와 통기타" },
  { to: 1989, name: "컬러 혁명과 호돌이" },
  { to: 1994, name: "아날로그 여명" },
  { to: 1999, name: "삐삐와 PC통신" },
  { to: 2009, name: "밀레니엄 붉은 함성" },
  { to: 2019, name: "스마트 초연결" },
  { to: 2026, name: "숏폼의 시대" },
];
const eraOf = (y) => ERAS.find((e) => y <= e.to);
const BY_YEAR = items.reduce((m, it) => ((m[it.year] ||= []).push(it), m), {});
const itemsOf = (y) => BY_YEAR[y] ?? [];
const YEARS_WITH_DATA = YEARS.filter((y) => itemsOf(y).length);
const photoOf = (it) => itemPhotos[`${it.year}|${it.title}`] ?? null;
const AI_LICENSE = "AI 생성 이미지";
const hasRealPhoto = (it) => (photoOf(it) && photoOf(it).license !== AI_LICENSE ? 1 : 0);

// 긴 목록은 step개씩만 보여 준다.
function More({ items, step, className, render }) {
  const [count, setCount] = useState(step);
  return (
    <>
      <div className={className}>{items.slice(0, count).map((it) => render(it))}</div>
      {items.length > count && <Button className="more-btn" label={`더 보기 (${items.length - count}건 남음)`} onClick={() => setCount(count + step)} />}
    </>
  );
}

// 주소(#/1974/3, /1974/3, #/cat/음악, /cat/음악, #/item/포니 1, /search?q=라면) 화면 상태.
function parseRoute() {
  const hashRaw = location.hash.replace(/^#\/?/, "");
  const pathRaw = location.pathname.replace(/^\/+|\/+$/g, "");
  const raw = hashRaw || pathRaw;
  const empty = { year: null, month: null, itemTitle: null, routeCat: null, searchQuery: "" };

  // /search?q=... 또는 #/search?q=...
  if (raw.startsWith("search")) {
    const qStr = hashRaw.includes("?")
      ? hashRaw.slice(hashRaw.indexOf("?"))
      : location.search;
    const params = new URLSearchParams(qStr);
    const q = (params.get("q") || "").trim();
    return { ...empty, searchQuery: q };
  }

  if (!raw) return empty;
  const parts = raw.split("/").map((p) => {
    try { return decodeURIComponent(p.trim()); } catch { return p.trim(); }
  });

  // /cat/{카테고리} 또는 #/cat/{카테고리}
  if (parts[0] === "cat" && parts[1]) {
    const matchedCat = CATS.find((c) => c === parts[1]);
    if (matchedCat) return { ...empty, routeCat: matchedCat };
  }

  // /item/{제목} 또는 #/item/{제목}
  if (parts[0] === "item" && parts[1]) {
    const title = parts.slice(1).join("/");
    const found = items.find((i) => i.title === title) || items.find((i) => i.title.includes(title));
    if (found) return { year: found.year, month: found.month ?? null, itemTitle: found.title, routeCat: null, searchQuery: "" };
  }

  const y = Number(parts[0]);
  if (!YEARS.includes(y)) return empty;

  let month = null;
  let itemTitle = null;

  if (parts.length === 2) {
    if (parts[1] === "unknown") {
      month = "unknown";
    } else if (/^\d{1,2}$/.test(parts[1]) && Number(parts[1]) >= 1 && Number(parts[1]) <= 12) {
      month = Number(parts[1]);
    } else {
      itemTitle = parts[1];
    }
  } else if (parts.length >= 3) {
    if (parts[1] === "unknown") {
      month = "unknown";
    } else if (/^\d{1,2}$/.test(parts[1]) && Number(parts[1]) >= 1 && Number(parts[1]) <= 12) {
      month = Number(parts[1]);
    }
    itemTitle = parts.slice(2).join("/");
  }

  return { year: y, month, itemTitle, routeCat: null, searchQuery: "" };
}
const hashOf = (y, m) => (y ? `#/${y}${m ? "/" + m : ""}` : "#/");
const nearestWithData = (y) =>
  YEARS_WITH_DATA.reduce((best, d) => (Math.abs(d - y) < Math.abs(best - y) ? d : best), YEARS_WITH_DATA[0]);

const SHOWCASE_TITLES = [
  "현대 포니, 토리노 모터쇼 공개",
  "삼양라면 출시",
  "다마고치",
  "무선호출기 (삐삐)",
  "새우깡",
  "싸이월드 미니홈피",
  "아이폰 3GS 국내 출시",
  "포카칩",
];
const SHOWCASE_ITEMS = SHOWCASE_TITLES.map((t) => items.find((i) => i.title === t)).filter(Boolean);

const readReduce = () => {
  try { const saved = localStorage.getItem("reduceMotion"); return saved === null ? matchMedia("(prefers-reduced-motion: reduce)").matches : saved === "1"; }
  catch { return false; }
};

const readHyodo = () => {
  try { return localStorage.getItem("hyodo") === "1"; }
  catch { return false; }
};

export default function App() {
  const initialRoute = useMemo(() => parseRoute(), []);
  const [{ year, month, itemTitle, routeCat }, setRoute] = useState(initialRoute);
  const [cat, setCat] = useState("전체");
  const [query, setQuery] = useState(initialRoute.searchQuery || "");
  const [reduceMotion, setReduceMotion] = useState(readReduce);
  const [hyodo, setHyodo] = useState(readHyodo);
  const [share, setShare] = useState(null);
  const showToast = useToast();
  const setToast = useCallback((message) => { showToast({ body: <span className="toast">{message}</span>, uniqueID: "app", autoHideDuration: 2600 }); }, [showToast]);
  const [birth, setBirth] = useState("");
  const [cheerOpen, setCheerOpen] = useState(false);
  const [adminView, setAdminView] = useState(location.hash.startsWith("#/admin") || location.pathname === "/admin");
  const [goldenEraOpen, setGoldenEraOpen] = useState(false);
  const [instaModalItem, setInstaModalItem] = useState(null);
  const [writePostOpen, setWritePostOpen] = useState(false);
  const [photoOnly, setPhotoOnly] = useState(false);
  const [customPosts, setCustomPosts] = useState([]);
  const [deletingPostId, setDeletingPostId] = useState(null);
  const [postDelPassword, setPostDelPassword] = useState("");
  const [deletingPostBusy, setDeletingPostBusy] = useState(false);

  // Track public site visits once per page load. The server deduplicates by IP per KST day.
  useEffect(() => {
    if (location.hash.startsWith("#/admin") || location.pathname === "/admin") return;
    const send = (interacted) => fetch("/api/visits", {
      method: "POST",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ interacted, referrer: document.referrer, path: location.pathname + location.search + location.hash, webdriver: navigator.webdriver === true }),
    }).catch(() => {});
    const events = ["pointerdown", "keydown", "wheel", "touchstart"];
    const stop = () => events.forEach((type) => window.removeEventListener(type, onUse));
    function onUse(e) { if (e.isTrusted) { stop(); send(true); } }
    send(false).then(() => events.forEach((type) => window.addEventListener(type, onUse, { passive: true })));
    return stop;
  }, []);

  const handleDeletePost = async (postId) => {
    if (deletingPostBusy) return;
    if (!postDelPassword || postDelPassword.length !== 4) {
      setToast("비밀번호 4자리를 입력해 주세요.");
      return;
    }
    setDeletingPostBusy(true);
    try {
      const response = await fetch(`/api/posts?id=${encodeURIComponent(postId)}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: postId, password: postDelPassword }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) {
        throw new Error(result.error || "비밀번호가 일치하지 않습니다.");
      }

      setCustomPosts((prev) => prev.filter((p) => p.id !== postId));
      if (year && yearDataCache[year]) {
        setYearDataCache((prev) => ({
          ...prev,
          [year]: {
            ...prev[year],
            posts: (prev[year].posts || []).filter((p) => p.id !== postId),
          },
        }));
      }
      try {
        const saved = JSON.parse(localStorage.getItem("chueok_user_posts") || "[]");
        localStorage.setItem("chueok_user_posts", JSON.stringify(saved.filter((p) => p.id !== postId)));
      } catch {}

      setDeletingPostId(null);
      setPostDelPassword("");
      setToast("추억 사연이 삭제되었습니다.");
    } catch (err) {
      setToast(err.message || "사연을 삭제하지 못했어요.");
    } finally {
      setDeletingPostBusy(false);
    }
  };

  const handleReportPost = async (p) => {
    try {
      const response = await fetch("/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "report", id: p.id }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error();
      setToast("신고가 접수되었습니다.");
    } catch {
      setToast("신고를 접수하지 못했습니다. 다시 시도해 주세요.");
    }
  };

  const [detail, setDetail] = useState(null);
  const barRef = useRef(null);
  useEffect(() => {
    try { localStorage.setItem("hyodo", hyodo ? "1" : "0"); } catch {}
    document.documentElement.classList.toggle("big-type", hyodo); // rem 기준 전체(창 포함)를 키운다
  }, [hyodo]);

  // 딥링크 아이템 자동 열기
  useEffect(() => {
    if (year && itemTitle) {
      const list = itemsOf(year);
      const target = list.find((it) => it.title === itemTitle) ||
        items.find((it) => it.year === year && it.title.includes(itemTitle));
      if (target) {
        setDetail({ item: target, photo: photoOf(target) });
      }
    }
  }, [year, itemTitle]);

  // 상세를 닫으며 주소가 되돌아갈 때는 분류 선택을 풀지 않는다.
  const keepCat = useRef(false);

  const openDetail = (it, ph) => {
    setDetail({ item: it, photo: ph });
    if (it.year) {
      const m = it.month ? `/${it.month}` : "";
      const targetHash = `#/${it.year}${m}/${encodeURIComponent(it.title)}`;
      if (location.hash !== targetHash) {
        history.pushState({ detail: true }, "", targetHash);
      }
    }
  };

  const closeDetail = () => {
    setDetail(null);
    // 우리가 쌓은 방문 기록이면 되돌려서, 뒤로 가기 한 번이 헛돌지 않게 한다.
    if (history.state?.detail) { keepCat.current = true; history.back(); return; }
    if (year) {
      const base = hashOf(year, month);
      if (location.hash !== base) {
        history.replaceState(null, "", base);
      }
    }
  };

  useEffect(() => {
    const onPop = () => {
      const cur = parseRoute();
      setRoute(cur);
      if (cur.searchQuery) setQuery(cur.searchQuery);
      if (!cur.itemTitle && detail) {
        keepCat.current = true;
        setDetail(null);
      }
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, [detail]);

  // 연도별 D1 데이터 (사연, 댓글, 반응) 온디맨드 1회 묶음 조회
  const [yearDataCache, setYearDataCache] = useState({});
  const updateCommunity = (item, update) => {
    const target = `${item.year}_${item.title}`;
    setYearDataCache((prev) => {
      const data = prev[item.year];
      if (!data) return prev;
      return { ...prev, [item.year]: {
        ...data,
        reactions: update.reactions ? { ...data.reactions, [target]: update.reactions } : data.reactions,
        comments: update.comment ? { ...data.comments, [target]: [update.comment, ...(data.comments?.[target] || []).filter((c) => c.id !== update.comment.id)] } : data.comments,
      } };
    });
  };

  useEffect(() => {
    if (!year) { setCustomPosts([]); return; }
    let active = true;

    // 1. 로컬 저장소 사연 우선 로드
    let localPosts = [];
    try {
      const saved = JSON.parse(localStorage.getItem("chueok_user_posts") || "[]");
      localPosts = saved.filter((p) => Number(p.year) === year && (!p.status || p.status === "approved"));
    } catch {}
    setCustomPosts(localPosts);

    // 2. 해당 연도 데이터 D1 서버에서 '딱 1번' 묶음 호출
    if (!yearDataCache[year]) {
      fetch(`/api/year-data?year=${year}`)
        .then((r) => r.json())
        .then((d) => {
          if (d?.ok) {
            setYearDataCache((prev) => ({ ...prev, [year]: { ...d, posts: [...new Map([...(d.posts || []), ...(prev[year]?.posts || [])].map((p) => [p.id, p])).values()] } }));
            const serverPosts = d.posts || [];
            const map = new Map();
            [...localPosts, ...serverPosts].forEach((p) => map.set(p.id, p));
            if (active) setCustomPosts((current) => Array.from(new Map([...map.values(), ...current.filter((p) => Number(p.year) === year)].map((p) => [p.id, p])).values()));
          } else {
            if (active) setCustomPosts(localPosts);
          }
        })
        .catch(() => { if (active) setCustomPosts(localPosts); });
    } else {
      const serverPosts = yearDataCache[year]?.posts || [];
      const map = new Map();
      [...localPosts, ...serverPosts].forEach((p) => map.set(p.id, p));
      setCustomPosts(Array.from(map.values()));
    }
    return () => { active = false; };
  }, [year]);

  // 주소가 바뀌면(뒤로가기 포함) 화면을 따라가게
  useEffect(() => {
    const onHash = () => {
      const next = parseRoute();
      setRoute(next);
      if (!keepCat.current) setCat("전체");
      keepCat.current = false;
      if (next.searchQuery) setQuery(next.searchQuery);
      setAdminView(location.hash.startsWith("#/admin") || location.pathname === "/admin");
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  // SEO/UX 동적 페이지 타이틀 반영
  useEffect(() => {
    if (query.trim()) {
      document.title = `“${query.trim()}” 검색 결과 — 추억 타임머신`;
    } else if (routeCat) {
      document.title = `${routeCat} 추억 모음 — 추억 타임머신`;
    } else if (year) {
      document.title = `${year}년${month && month !== "unknown" ? ` ${month}월` : ""} 추억 — 추억 타임머신`;
    } else {
      document.title = "추억 타임머신 — 1950~2026 대한민국 연도별 추억 아카이브";
    }
  }, [year, month, routeCat, query]);
  const go = (y, m = null) => { location.hash = hashOf(y, m); };

  useEffect(() => { try { localStorage.setItem("reduceMotion", reduceMotion ? "1" : "0"); } catch {} }, [reduceMotion]);

  // 선택한 연도를 다이얼 가운데로
  useEffect(() => {
    const bar = barRef.current;
    const center = () => {
      const selected = bar?.querySelector(".sel") || bar?.querySelector('[data-year="1988"]');
      if (selected) bar.scrollTo({ left: selected.offsetLeft - bar.clientWidth / 2 + selected.offsetWidth / 2, behavior: reduceMotion ? "auto" : "smooth" });
    };
    center();
    addEventListener("resize", center);
    return () => removeEventListener("resize", center);
  }, [year, reduceMotion]);

  // ←/→ 키로 연도 이동 (입력 중엔 무시)
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.("input,textarea,select,button,a,[contenteditable=true]") || !year) return;
      if (e.key === "ArrowLeft" && year > YEARS[0]) go(year - 1);
      if (e.key === "ArrowRight" && year < YEARS.at(-1)) go(year + 1);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [year]);

  const onBarWheel = (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) barRef.current.scrollLeft += e.deltaY; };
  const nudge = (dir) => barRef.current.scrollBy({ left: dir * 320, behavior: reduceMotion ? "auto" : "smooth" });

  const yearItems = year ? itemsOf(year) : [];
  const monthCount = (m) => yearItems.filter((it) => it.month === m).length + customPosts.filter((p) => p.month === m).length;
  const shown = useMemo(() => {
    const list = month ? yearItems.filter((i) => month === "unknown" ? !i.month : i.month === month) : yearItems;
    return cat === "전체" ? list : list.filter((i) => i.cat === cat);
  }, [year, month, cat]);
  const shownPosts = customPosts.filter((p) => (!month || (month === "unknown" ? !p.month : p.month === month)) && (cat === "전체" || p.category === cat));

  const photoItems = useMemo(() => shown.filter((it) => photoOf(it)), [shown]);
  const textItems = useMemo(() => shown.filter((it) => !photoOf(it)), [shown]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 1) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const qCompact = q.replace(/\s+/g, "");
    const ranked = items.map((item, index) => {
      const title = item.title.toLowerCase();
      const category = item.cat.toLowerCase();
      const summary = item.summary.toLowerCase();
      const hay = `${item.year} ${category} ${title} ${summary}`;
      const matches = tokens.every((token) => hay.includes(token)) || hay.replace(/\s+/g, "").includes(qCompact);
      const score = title === q ? 4 : title.startsWith(q) ? 3 : title.includes(q) ? 2 : category.includes(q) ? 1 : 0;
      return { item, index, matches, score };
    }).filter((entry) => entry.matches).sort((a, b) => b.score - a.score || hasRealPhoto(b.item) - hasRealPhoto(a.item) || a.index - b.index);
    return dedupeResults(ranked.map((entry) => entry.item)).slice(0, 50);
  }, [query]);

  const routeCatItems = useMemo(() => {
    if (!routeCat) return [];
    return items.filter((i) => i.cat === routeCat).slice(0, 60);
  }, [routeCat]);

  const shareUrl = (it) => {
    const m = it.month ? `/${it.month}` : "";
    return `${location.origin}${location.pathname}#/${it.year}${m}/${encodeURIComponent(it.title)}`;
  };
  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); setToast(msg); }
    catch { setToast("복사하지 못했습니다. 주소창의 링크를 직접 복사해 주세요."); }
  }
  async function nativeShare() {
    try { await navigator.share(share); setShare(null); } catch { /* 사용자가 취소 */ }
  }

  function goBirth(e) {
    e.preventDefault();
    const y = Number(e.currentTarget.querySelector("input").value);
    if (!YEARS.includes(y)) { setToast("1950~2026 사이 연도를 입력해 주세요."); return; }
    go(y);
  }

  const sharePayload = (it) => ({ title: `${it.title} (${it.year}) · 추억 타임머신`, text: it.summary, url: shareUrl(it) });
  const community = (it) => ({
    initialReactions: yearDataCache[it.year]?.reactions?.[`${it.year}_${it.title}`],
    initialComments: yearDataCache[it.year]?.comments?.[`${it.year}_${it.title}`],
    onCommunityUpdate: (update) => updateCommunity(it, update),
    onToast: setToast,
  });
  const openFromCard = (it, ph) => (e) => { if (!e.target.closest("button, a, input, textarea, select")) openDetail(it, ph); };
  const asItem = (p) => ({ ...p, cat: p.category, summary: p.content, sources: [] });

  // 사진 카드와 목차 줄이 같이 쓰는 몸통
  const itemCard = (it, ph) => {
    const ok = it.sources.length > 0 && it.confidence !== "low";
    const payload = sharePayload(it);
    return (
      <article className={`card ${ph ? "has-photo" : "no-photo"}`} key={it.title} onClick={openFromCard(it, ph)}>
        {ph ? (
          <figure className="card-figure">
            <Photo src={ph.thumb} alt={ph.title || it.title} year={it.year} />
            <figcaption>{ph.license === "AI 생성 이미지" ? "AI 생성 이미지" : "출처 사진"}: {ph.artist}, {ph.license}, <a href={ph.page} target="_blank" rel="noopener">원본</a></figcaption>
          </figure>
        ) : (
          <span className="card-date" aria-hidden="true"><b>{it.month ?? "?"}</b><span>{it.month ? "월" : "달 모름"}</span></span>
        )}
        <div className="card-body">
          <h3>{it.title}</h3>
          <div className="meta">
            <span className="tag">{it.month ? `${it.year}년 ${it.month}월` : `${it.year}년 · 월 미확인`}</span>
            <span className="tag">{it.cat}</span>
            {!ok && <span className="tag warn">출처 확인 중</span>}
          </div>
          <p className="card-excerpt">{it.summary}</p>
          {it.sources.length > 0 && (
            <div className="src">출처 {it.sources.map((s, k) => <a key={k} href={s.url} target="_blank" rel="noopener">{s.name || "링크"}</a>)}</div>
          )}
          <div className="card-actions">
            <Button className="detail-open" label="자세히 보기" onClick={() => openDetail(it, ph)} />
            <Button className="share-btn" variant="ghost" label="공유하기" tooltip="공유하기" icon={ShareIcon} onClick={() => setShare(payload)} />
            <ShareButtons share={payload} onInstagram={() => setInstaModalItem({ item: it, photo: ph })} onToast={setToast} />
          </div>
          <CardCommunity item={it} {...community(it)} />
        </div>
      </article>
    );
  };

  const storyCard = (p) => {
    const it = asItem(p);
    const payload = { title: `${p.title} (${p.year}) · 추억 사연`, text: p.content, url: shareUrl(p) };
    return (
      <article className="card story" key={p.id} onClick={openFromCard(it, null)}>
        <div className="card-body">
          <h3>{p.title}</h3>
          <div className="meta">
            <span className="tag">{p.month ? `${p.year}년 ${p.month}월` : `${p.year}년`}</span>
            <span className="tag">{p.category}</span>
            <span className="tag">시민 사연</span>
          </div>
          <p className="card-excerpt story-text">{p.content}</p>
          <div className="src">글쓴이 <b>{p.author || "익명의 시간여행자"}</b>, {new Date(p.at).toLocaleDateString("ko-KR")}</div>
          <div className="card-actions">
            <Button className="detail-open" label="자세히 보기" onClick={() => openDetail(it, null)} />
            <Button className="share-btn" variant="ghost" label="공유하기" tooltip="공유하기" icon={ShareIcon} onClick={() => setShare(payload)} />
            <ShareButtons share={payload} onInstagram={() => setInstaModalItem({ item: { year: p.year, month: p.month, cat: p.category, title: p.title, summary: p.content }, photo: null })} onToast={setToast} />
            <Button className="post-report-btn" variant="ghost" label="신고" aria-label="사연 신고" onClick={() => handleReportPost(p)} />
            <Button className="post-del-btn" variant="ghost" label="삭제" aria-label="사연 삭제" onClick={() => { setDeletingPostId(deletingPostId === p.id ? null : p.id); setPostDelPassword(""); }} />
          </div>
          {deletingPostId === p.id && (
            <form className="post-del-form del-form" onSubmit={(e) => { e.preventDefault(); handleDeletePost(p.id); }}>
              <TextInput containerClassName="del-pwd-input" type="password" label="사연 삭제용 비밀번호 4자리" isLabelHidden placeholder="비밀번호 4자리" inputMode="numeric" hasAutoFocus value={postDelPassword} onChange={(v) => setPostDelPassword(v.replace(/[^0-9]/g, "").slice(0, 4))} />
              <Button type="submit" variant="destructive" label="확인" isDisabled={deletingPostBusy} />
              <Button label="취소" onClick={() => { setDeletingPostId(null); setPostDelPassword(""); }} />
            </form>
          )}
          <CardCommunity item={{ year: p.year, title: p.title }} {...community(p)} />
        </div>
      </article>
    );
  };

  const resultList = (list) => (
    <ul className="result-list">
      {list.map((it) => (
        <li key={`${it.year}|${it.month ?? ""}|${it.title}`}>
          <a href={`${hashOf(it.year, it.month)}/${encodeURIComponent(it.title)}`} onClick={(e) => { e.preventDefault(); openDetail(it, photoOf(it)); }}>
            <span className="r-year">{it.year}{it.month ? `.${it.month}` : ""}</span>
            <span className="r-title">{it.title}</span>
            <span className="r-cat">{it.cat}{photoOf(it)?.license === AI_LICENSE && " · AI 생성 이미지"}</span>
            <span className="r-summary">{it.summary}</span>
            {photoOf(it) && <img className="r-photo" src={photoOf(it).thumb} alt="" loading="lazy" />}
          </a>
        </li>
      ))}
    </ul>
  );

  const q = query.trim();
  const unknownCount = yearItems.filter((i) => !i.month).length + customPosts.filter((p) => !p.month).length;
  const catBase = month ? yearItems.filter((i) => month === "unknown" ? !i.month : i.month === month) : yearItems;
  const catPosts = month ? customPosts.filter((p) => month === "unknown" ? !p.month : p.month === month) : customPosts;

  return (
    <div className={`app ${reduceMotion ? "rm" : ""} ${hyodo ? "hyodo" : ""}`}>
      <header className="top">
        <a className="brand" href="#/">추억 타임머신</a>
        <Button
          className="hyodo-toggle-btn"
          label={hyodo ? "보통 글씨" : "큰 글씨"}
          aria-pressed={hyodo}
          onClick={() => { setHyodo((v) => !v); setToast(!hyodo ? "큰 글씨로 바꿨습니다." : "보통 글씨로 바꿨습니다."); }}
        />
        <TextInput containerClassName="search" type="search" label="추억 검색" isLabelHidden startIcon="search" placeholder="추억 검색 (예: 라면, 통기타)" value={query} onChange={setQuery} />
        <nav className="tools" aria-label="바로 하기">
          <Button className="golden-era-btn" variant="ghost" label="황금기 테스트" onClick={() => setGoldenEraOpen(true)} />
          <Button className="write-post-btn" variant="ghost" label="사연 남기기" onClick={() => setWritePostOpen(true)} />
          <Button className="cheer-btn" variant="ghost" label="응원하기" onClick={() => setCheerOpen(true)} />
          <Button className="motion-btn" variant="ghost" label={reduceMotion ? "효과 켜기" : "효과 줄이기"} aria-pressed={reduceMotion} onClick={() => setReduceMotion((v) => !v)} />
        </nav>
      </header>

      <div className="dial">
        <Button className="dial-arrow" variant="ghost" label="이전 연도들" isIconOnly icon={<span aria-hidden="true">‹</span>} onClick={() => nudge(-1)} />
        <nav className="yearbar" ref={barRef} onWheel={onBarWheel} aria-label="연도 선택">
          {YEARS.map((y) => {
            const count = itemsOf(y).length;
            const sel = y === year;
            return (
              <a key={y} data-year={y} href={hashOf(y)} className={`yb ${sel ? "sel" : ""} ${count ? "has" : ""}`} aria-current={sel ? "page" : undefined} aria-label={`${y}년, ${count ? `자료 ${count}개` : "준비 중"}`}>
                {y}
              </a>
            );
          })}
        </nav>
        <Button className="dial-arrow" variant="ghost" label="다음 연도들" isIconOnly icon={<span aria-hidden="true">›</span>} onClick={() => nudge(1)} />
      </div>

      <main>
        {adminView && <AdminCheers onToast={setToast} />}

        {!adminView && q && (
          <section className="results" aria-live="polite">
            <h2 className="sec-h">“{q}” 검색 결과 {results.length}{results.length === 50 ? "+" : ""}건 · 제목과 가까운 순</h2>
            {results.length === 0 && <div className="empty">맞는 추억이 없습니다. 다른 낱말로 찾아보세요.</div>}
            {resultList(results)}
          </section>
        )}

        {!adminView && !q && routeCat && !year && (
          <section className="results" aria-live="polite">
            <h2 className="sec-h">{routeCat} 추억 모음 ({items.filter((i) => i.cat === routeCat).length}건)</h2>
            {resultList(routeCatItems)}
          </section>
        )}

        {!adminView && !q && !routeCat && !year && (
          <section className="home">
            <div className="home-hero">
              <h1 className="lead">그해의 노래, 과자, 물건</h1>
              <Leaf className="birth-leaf" band="1950년부터 2026년까지">
                <span className={`leaf-num ${birth ? "" : "ghost-num"}`} aria-hidden="true">{birth || "1965"}</span>
                <form className="birth" onSubmit={goBirth}>
                  <TextInput id="birth" size="lg" label="태어난 해" inputMode="numeric" placeholder="예: 1965" value={birth} onChange={(v) => setBirth(v.replace(/\D/g, "").slice(0, 4))} />
                  <Button type="submit" size="lg" variant="primary" className="primary" label="그해로 가기" />
                </form>
              </Leaf>
              <nav className="quick" aria-label="자주 찾는 해">
                {[1953, 1965, 1974, 1979, 1988, 1997, 2002, 2010, 2020].filter((y) => itemsOf(y).length).map((y) => (
                  <a key={y} className="chip" href={hashOf(y)}>{y}</a>
                ))}
              </nav>
            </div>

            <section className="editorial" aria-label="시대 이야기">
              <h2>시대 이야기</h2>
              <p>기록으로 확인한 사건을 당시의 일상과 함께 살펴봅니다. 각 이야기에서 원문 출처와 관련 추억을 확인할 수 있습니다.</p>
              {[1963, 1982, 1988, 1997, 2002, 2018].map((y) => (
                <article key={y}>
                  <h3><a href={hashOf(y)}>{y}년 · {editorial[y].title}</a></h3>
                  <details><summary>이야기 읽기</summary><p>{editorial[y].paragraphs[0]}</p></details>
                  <p><a href={editorial[y].url} target="_blank" rel="noopener noreferrer">출처: {editorial[y].source}</a></p>
                </article>
              ))}
            </section>

            <div className="home-showcase">
              <h2 className="sec-h">사진으로 먼저 구경하기</h2>
              <p className="note">사진을 누르면 그 시절 이야기와 출처를 함께 볼 수 있어요.</p>
              <div className="album">
                {SHOWCASE_ITEMS.map((it, i) => {
                  const ph = photoOf(it);
                  if (!ph) return null;
                  return (
                    <figure key={it.year + it.title} className="snap">
                      <a className="showcase-card" href={`${hashOf(it.year, it.month)}/${encodeURIComponent(it.title)}`} onClick={(e) => { e.preventDefault(); openDetail(it, ph); }}>
                        <Photo src={ph.thumb} alt={ph.title || it.title} year={it.year} eager={i < 4} />
                        <span className="snap-year">{it.year}년</span>
                        <span className="snap-title">{it.title}</span>
                      </a>
                      <figcaption><a href={ph.page} target="_blank" rel="noopener">{ph.license === "AI 생성 이미지" ? "AI 생성 이미지" : "출처 사진"} · {ph.artist} · {ph.license}</a></figcaption>
                    </figure>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {!adminView && !q && year && (
          <section className="year-view" key={year}>
            <div className="year-head">
              {year > YEARS[0] ? <a className="turn" href={hashOf(year - 1)} aria-label={`${year - 1}년으로`}>{year - 1}년</a> : <span />}
              <Leaf className="year-leaf" band={eraOf(year).name}><h2>{year}</h2></Leaf>
              {year < YEARS.at(-1) ? <a className="turn" href={hashOf(year + 1)} aria-label={`${year + 1}년으로`}>{year + 1}년</a> : <span />}
            </div>

            {editorial[year] && (
              <details className="editorial fold" key={year}>
                <summary>{editorial[year].title} <small>이야기 읽기</small></summary>
                {editorial[year].paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                <p><a href={editorial[year].url} target="_blank" rel="noopener noreferrer">출처: {editorial[year].source}</a></p>
              </details>
            )}
            {yearItems.length === 0 ? (
              <div className="empty">
                {year}년 자료는 준비 중입니다. <a href={hashOf(nearestWithData(year))}>가까운 {nearestWithData(year)}년 보기</a>
              </div>
            ) : (
              <>
                <nav className="months" aria-label={`${year}년 월 선택`}>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
                    const n = monthCount(m);
                    return n ? (
                      <a key={m} className={`moon has ${m === month ? "on" : ""}`} href={hashOf(year, m)} aria-label={`${m}월, ${n}개`} aria-current={m === month ? "page" : undefined}>
                        <b>{m}월</b><span>{n}개</span>
                      </a>
                    ) : (
                      <span key={m} className="moon" aria-hidden="true"><b>{m}월</b><span>없음</span></span>
                    );
                  })}
                  <a className={`core ${month ? "" : "on"}`} href={hashOf(year)} aria-current={month ? undefined : "page"} aria-label={`${year}년 전체 보기`}>1년 전체</a>
                  <a className={`unknown-month ${month === "unknown" ? "on" : ""}`} href={hashOf(year, "unknown")} aria-current={month === "unknown" ? "page" : undefined}>월 미확인 {unknownCount}개</a>
                </nav>

                <div className="filters">
                  <TabList className="cats" size="lg" overflow="scroll" aria-label="분류" value={cat} onChange={setCat}>
                    {["전체", ...CATS].map((c) => {
                      const n = c === "전체" ? catBase.length + catPosts.length : catBase.filter((i) => i.cat === c).length + catPosts.filter((p) => p.category === c).length;
                      if (c !== "전체" && !n) return null;
                      return <Tab key={c} value={c} label={c} data-cat={c} endContent={<small>{n}</small>} />;
                    })}
                  </TabList>
                </div>

                <div className="count-row">
                  <p className="note">
                    {photoOnly ? `사진 있는 추억 ${shown.filter((it) => photoOf(it)).length}개` : month ? `${month === "unknown" ? "월 미확인" : `${month}월`} 추억 ${shown.length + shownPosts.length}개` : `${year}년 추억 ${yearItems.length + customPosts.length}개`}
                  </p>
                  <Button className="photo-filter" label={`사진만 보기 (${yearItems.filter((it) => photoOf(it)).length})`} aria-pressed={photoOnly} variant={photoOnly ? "primary" : "secondary"} onClick={() => setPhotoOnly((value) => !value)} />
                </div>

                {photoItems.length > 0 && (
                  <section className="block" aria-label={`${year}년 사진 갤러리`}>
                    <h3 className="block-h">사진첩 <small>{photoItems.length}장</small></h3>
                    <More key={`${year}-${month}-${cat}`} items={photoItems} step={6} className="photo-grid" render={(it) => itemCard(it, photoOf(it))} />
                  </section>
                )}

                {month && photoItems.length === 0 && yearItems.some((it) => photoOf(it)) && (
                  <section className="block" aria-label={`${year}년 다른 달 사진`}>
                    <h3 className="block-h">{year}년 다른 달의 사진</h3>
                    <p className="note">{month === "unknown" ? "월 미확인" : `${month}월`}에는 등록된 사진이 아직 없습니다.</p>
                    <div className="album small">
                      {yearItems.filter((it) => photoOf(it)).slice(0, 3).map((it) => (
                        <button type="button" key={it.title} className="showcase-card" onClick={() => openDetail(it, photoOf(it))}>
                          <Photo src={photoOf(it).thumb} alt={photoOf(it).title || it.title} year={it.year} />
                          <span className="snap-year">{it.month ? `${it.month}월` : `${it.year}년`}</span>
                          <span className="snap-title">{it.title}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {!photoOnly && shownPosts.length > 0 && (
                  <section className="block" aria-label="이용자 추억 사연">
                    <div className="block-top">
                      <h3 className="block-h">우리들의 사연 <small>{shownPosts.length}편</small></h3>
                      <Button className="write-post-inline-btn" label="나도 사연 남기기" onClick={() => setWritePostOpen(true)} />
                    </div>
                    <div className="toc">{shownPosts.map(storyCard)}</div>
                  </section>
                )}

                {!photoOnly && textItems.length > 0 && (
                  <section className="block" aria-label="그 시절 한 줄 아카이브">
                    <h3 className="block-h">그해 목차 <small>{textItems.length}건</small></h3>
                    {month ? (
                      <More key={`${year}-${month}-${cat}`} items={textItems} step={10} className="toc" render={(it) => itemCard(it, null)} />
                    ) : (
                      [...Array.from({ length: 12 }, (_, i) => i + 1), null].map((m) => {
                        const group = textItems.filter((it) => (it.month || null) === m);
                        return group.length > 0 && (
                          <details className="fold month-fold" key={`${year}-${m}-${cat}`}>
                            <summary>{m ? `${m}월` : "월 미확인"} <small>{group.length}건</small></summary>
                            <More items={group} step={10} className="toc" render={(it) => itemCard(it, null)} />
                          </details>
                        );
                      })
                    )}
                  </section>
                )}

                {(photoOnly ? photoItems.length === 0 : shown.length === 0 && shownPosts.length === 0) && (
                  <div className="empty">{photoOnly ? "이 조건에 맞는 사진이 아직 없습니다." : "이 분류에는 자료가 없습니다."}</div>
                )}

                <section className="block" aria-label={`${year}년 그 시절 한 줄 뉴스와 유행어`}>
                  <h3 className="block-h">{year}년에 많이 하던 말과 소식</h3>
                  <div className="words">
                    {yearItems.filter((it) => it.cat === "유행어·풍속" || it.cat === "사건·생활상" || !photoOf(it)).slice(0, 24).map((it) => (
                      <button key={it.title} type="button" className="word" onClick={() => openDetail(it, photoOf(it))}>{it.title}</button>
                    ))}
                  </div>
                </section>

                {month && month !== "unknown" && shown.length < 5 && (
                  <section className="block" aria-label={`${year}년 연중 대표 추억`}>
                    <h3 className="block-h">{year}년의 다른 추억</h3>
                    <div className="words">
                      {yearItems.filter((it) => !it.month || it.month !== month).slice(0, 4).map((it) => (
                        <button key={it.title} type="button" className="word" onClick={() => openDetail(it, photoOf(it))}>{it.title}</button>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </section>
        )}
      </main>

      {detail && (
        <Sheet className="detail-dialog" label={detail.item.title} width={560} onClose={closeDetail}>
          <Button className="close-x" variant="ghost" label="상세 닫기" isIconOnly icon={<span aria-hidden="true">✕</span>} onClick={closeDetail} />
          {detail.photo && (
            <figure className="detail-photo">
              <Photo src={detail.photo.thumb} alt={detail.photo.title || detail.item.title} year={detail.item.year} eager />
              <figcaption>{detail.photo.license === "AI 생성 이미지" ? "AI 생성 이미지" : "출처 사진"}: {detail.photo.artist}, {detail.photo.license}, <a href={detail.photo.page} target="_blank" rel="noopener">원본 사료</a></figcaption>
            </figure>
          )}
          <h2 id="detail-title">{detail.item.title}</h2>
          <div className="meta">
            <span className="tag">{detail.item.year}년 · {detail.item.month ? `${detail.item.month}월` : "월 미확인"}</span>
            <span className="tag">{detail.item.cat}</span>
          </div>
          <p className="detail-summary">{detail.item.summary}</p>
          {detail.item.sources?.length > 0 && (
            <div className="src">출처 {detail.item.sources.map((s, k) => <a key={k} href={s.url} target="_blank" rel="noopener">{s.name || "출처 문서"}</a>)}</div>
          )}
          <div className="stack">
            <Button
              variant="primary" size="lg" className="primary modal-share-btn" label="단톡방에 보내기"
              onClick={() => {
                closeDetail(); // 상세를 먼저 닫아 공유 창 하나만 남긴다
                setShare({ ...sharePayload(detail.item), item: detail.item, photo: detail.photo });
              }}
            />
            <Button size="lg" className="modal-insta-btn" label="인스타 카드 만들기" onClick={() => { closeDetail(); setInstaModalItem({ item: detail.item, photo: detail.photo }); }} />
          </div>
        </Sheet>
      )}

      {share && (
        <Sheet label="공유" className="share-sheet" width={400} onClose={() => setShare(null)}>
          <h2>{share.title}</h2>
          <p className="note">야 너 이거 기억나? ㅋㅋㅋ 단톡방에 보내 보세요.</p>
          <div className="stack">
            {typeof navigator.share === "function" && <Button size="lg" variant="primary" label="기기 공유 (카톡·인스타 등)" onClick={nativeShare} data-autofocus="" />}
            <Button size="lg" label="링크 복사" onClick={() => copy(share.url, "링크를 복사했어요")} />
            <Button size="lg" label="공유 글 복사" onClick={() => copy(`야 너 이거 기억나? ㅋㅋㅋ ${share.title}\n\n${share.text}\n\n지금 바로 보기:\n${share.url}`, "공유 글을 복사했어요. 인스타·블로그에 붙여 넣으세요")} />
            <Button size="lg" variant="ghost" label="닫기" onClick={() => setShare(null)} />
          </div>
        </Sheet>
      )}

      {cheerOpen && <CheerSheet onClose={() => setCheerOpen(false)} onToast={setToast} />}

      {instaModalItem && (
        <InstagramCardModal item={instaModalItem.item} photo={instaModalItem.photo} onClose={() => setInstaModalItem(null)} onToast={setToast} />
      )}

      {goldenEraOpen && (
        <GoldenEraModal onClose={() => setGoldenEraOpen(false)} onToast={setToast} onSelectYear={(y) => go(y)} />
      )}

      {writePostOpen && (
        <WritePostModal
          defaultYear={year || 1997}
          onClose={() => setWritePostOpen(false)}
          onToast={setToast}
          onPostCreated={(newPost) => {
            if (newPost.status !== "approved") return;
            setYearDataCache((prev) => prev[newPost.year] ? { ...prev, [newPost.year]: { ...prev[newPost.year], posts: [newPost, ...(prev[newPost.year].posts || [])] } } : prev);
            if (newPost.year === year) setCustomPosts((prev) => [newPost, ...prev]);
          }}
        />
      )}

      <footer className="foot">
        자료는 위키백과·공공기관 등 공개 출처를 요약했습니다. 사진의 출처와 라이선스를 표시합니다. <a href="/privacy.html">개인정보처리방침</a>
      </footer>
    </div>
  );
}

const ShareIcon = (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V3m-5 5 5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>
);

// 응원 한마디 작성 창: 누구나 쓸 수 있고, 읽기는 관리자만
function CheerSheet({ onClose, onToast }) {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (!message.trim()) { onToast("응원 내용을 적어 주세요."); return; }
    setSending(true);
    try {
      const response = await fetch("/api/cheer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: message.trim() }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error || "응원을 보내지 못했습니다. 다시 시도해 주세요.");
      onToast("응원을 보냈어요. 고맙습니다!");
      onClose();
    } catch (error) {
      onToast(error.message || "응원을 남기지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setSending(false);
    }
  }
  return (
    <Sheet label="개발자에게 응원 한마디" onClose={onClose}>
      <form className="cheer-form stack" onSubmit={submit}>
        <h2>개발자에게 응원 한마디</h2>
        <p className="note">익명으로 남긴 글은 관리자만 볼 수 있어요.</p>
        <TextArea label="응원 내용" isLabelHidden value={message} onChange={setMessage} maxLength={500} rows={5} placeholder="예: 1974년 보다가 울컥했어요. 고마워요" hasAutoFocus />
        <Button type="submit" size="lg" variant="primary" className="primary" label={sending ? "보내는 중…" : "보내기"} isDisabled={sending} />
        <Button size="lg" variant="ghost" label="닫기" onClick={onClose} />
      </form>
    </Sheet>
  );
}

// 관리자 전용: 비밀번호는 현재 화면에만 보관한다.
function AdminCheers({ onToast }) {
  const [key, setKey] = useState("");
  const [rows, setRows] = useState(null);
  const [posts, setPosts] = useState(null);
  const [activeTab, setActiveTab] = useState("posts");
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState(null);
  async function load(more = false) {
    setLoading(true);
    try {
      const query = more && cursor ? `?${new URLSearchParams({ beforeAt: cursor.at, beforeId: cursor.id })}` : "";
      const response = await fetch(`/api/cheer${query}`, { headers: { "x-admin-key": key }, cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok || !Array.isArray(result.rows)) throw new Error(result.error || "응원 목록을 불러오지 못했습니다.");
      setRows((current) => more ? [...current, ...result.rows.filter((row) => !current.some((existing) => existing.id === row.id))] : result.rows);
      setCursor(result.rows.at(-1) || (more ? cursor : null));
      setHasMore(result.hasMore === true);
      if (!more) await loadPosts();
    } catch {
      if (!more) setRows(null);
      onToast("응원 목록을 불러오지 못했습니다. 비밀번호와 연결을 확인해 주세요.");
    } finally {
      setLoading(false);
    }
  }
  async function loadPosts() {
    try {
      const response = await fetch("/api/posts", { headers: { "x-admin-key": key }, cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok || !Array.isArray(result.posts)) throw new Error();
      setPosts(result.posts);
    } catch {
      setPosts(null);
      onToast("검토 대기 사연을 불러오지 못했습니다. 비밀번호와 연결을 확인해 주세요.");
    }
  }
  async function moderate(id, action) {
    try {
      const response = await fetch("/api/posts", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-admin-key": key },
        body: JSON.stringify({ id, action }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error || "처리하지 못했습니다.");
      setPosts((current) => current.filter((post) => post.id !== id));
      onToast(action === "approve" ? "사연을 승인해 공개했습니다." : "사연을 반려했습니다.");
    } catch (err) {
      onToast(err.message || "사연 검토를 저장하지 못했습니다.");
    }
  }
  async function remove(id) {
    if (!confirm("이 응원 글을 지울까요?")) return;
    try {
      const response = await fetch(`/api/cheer?id=${encodeURIComponent(id)}`, { method: "DELETE", headers: { "x-admin-key": key } });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error();
      setRows((current) => current.filter((row) => row.id !== id));
      onToast("지웠습니다.");
    } catch {
      onToast("지우지 못했습니다.");
    }
  }
  return (
    <section className="admin">
      <h2 className="sec-h">사용자 사연 검토 및 응원 관리</h2>
      {!rows ? (
        <form className="birth" onSubmit={(e) => { e.preventDefault(); load(); }}>
          <TextInput type="password" label="관리자 비밀번호" value={key} onChange={setKey} autoComplete="current-password" />
          <Button type="submit" variant="primary" label={loading ? "불러오는 중…" : "열기"} isDisabled={loading || !key} />
        </form>
      ) : (
        <>
          <nav aria-label="관리자 메뉴" className="card-actions">
            <Button variant={activeTab === "posts" ? "primary" : "ghost"} label={`사연 검토 (${posts?.length ?? "…"})`} aria-pressed={activeTab === "posts"} onClick={() => setActiveTab("posts")} />
            <Button variant={activeTab === "cheers" ? "primary" : "ghost"} label={`응원 한마디 (${rows.length})`} aria-pressed={activeTab === "cheers"} onClick={() => setActiveTab("cheers")} />
            <Button variant={activeTab === "visits" ? "primary" : "ghost"} label="방문 통계" aria-pressed={activeTab === "visits"} onClick={() => setActiveTab("visits")} />
            <Button variant="ghost" label="새로고침" onClick={() => load()} isDisabled={loading} />
          </nav>
          {activeTab === "visits" ? <VisitorAnalytics adminKey={key} /> : activeTab === "posts" ? (
            <>
              {posts === null && <p className="note">검토 대기 사연을 불러오지 못했습니다. 새로고침을 눌러 다시 시도해 주세요.</p>}
              {posts?.length === 0 && <div className="empty">검토할 사연이 없습니다.</div>}
              <ul className="result-list">
                {posts?.map((post) => (
                  <li key={post.id} className="cheer-item">
                    <div><b>{post.year}년{post.month ? ` ${post.month}월` : ""} · {post.category}</b> <span className="r-cat">{new Date(post.at).toLocaleString("ko-KR")}</span></div>
                    <h3>{post.title}</h3>
                    <p className="story-text">{post.content}</p>
                    <p className="note">작성자: {post.author} · 신고 {post.reports || 0}회{post.status === "reported" ? " · 신고 검토" : ""}</p>
                    <div className="card-actions">
                      <Button variant="primary" label="승인하고 공개" onClick={() => moderate(post.id, "approve")} />
                      <Button variant="destructive" label="반려" onClick={() => moderate(post.id, "reject")} />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              {rows.length === 0 && <div className="empty">아직 응원 글이 없습니다.</div>}
              <ul className="result-list">
                {rows.map((r) => (
                  <li key={r.id} className="cheer-item">
                    <div><b>익명</b> <span className="r-cat">{new Date(r.at).toLocaleString("ko-KR")}</span></div>
                    <p>{r.message}</p>
                    <Button variant="ghost" label="삭제" onClick={() => remove(r.id)} />
                  </li>
                ))}
              </ul>
              {hasMore && <Button label={loading ? "불러오는 중…" : "더 보기"} isDisabled={loading} onClick={() => load(true)} />}
            </>
          )}
        </>
      )}
    </section>
  );
}
