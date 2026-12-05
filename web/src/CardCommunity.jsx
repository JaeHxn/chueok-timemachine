import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TextArea } from "@astryxdesign/core/TextArea";

const REACTION_CONFIG = [
  { key: "ah", label: "아 이거" },
  { key: "kkk", label: "ㅋㅋㅋ" },
  { key: "weep", label: "울컥" },
  { key: "b486", label: "486" },
  { key: "b8282", label: "8282" },
  { key: "agree", label: "인정" },
  { key: "daebak", label: "대박" },
];

export default function CardCommunity({ item, onToast, initialReactions, initialComments, onCommunityUpdate }) {
  const targetId = `${item.year}_${item.title}`;
  const [openComments, setOpenComments] = useState(false);
  const [openReactions, setOpenReactions] = useState(false);
  const [reactions, setReactions] = useState(() => initialReactions || { ah: 0, kkk: 0, weep: 0, b486: 0, b8282: 0, agree: 0, daebak: 0, like: 0 });
  const [userActiveReactions, setUserActiveReactions] = useState(new Set());
  const [comments, setComments] = useState(() => initialComments || []);
  const [newComment, setNewComment] = useState("");
  const [password, setPassword] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [delPassword, setDelPassword] = useState("");
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [author, setAuthor] = useState(() => {
    try {
      return localStorage.getItem("chueok_nickname") || "";
    } catch {
      return "";
    }
  });
  const [submitting, setSubmitting] = useState(false);
  const [reacting, setReacting] = useState(false);

  // 로컬 스토리지 키
  const reactLocalKey = `react_user_${targetId}`;
  const reactStateKey = `react_state_${targetId}`;
  const cmtLocalKey = `cmt_local_${targetId}`;

  // 부모(연도 1회 묶음 조회)로부터 데이터 전달받았을 때 또는 로컬 데이터와 병합
  useEffect(() => {
    try {
      const savedState = JSON.parse(localStorage.getItem(reactStateKey) || "null");
      const savedUserReactions = savedState?.active ?? JSON.parse(localStorage.getItem(reactLocalKey) || "[]");
      setUserActiveReactions(new Set(savedUserReactions));

      // D1 서버 집계치와 로컬 상태 병합
      if (initialReactions) {
        setReactions(initialReactions);
      } else if (savedState?.counts) {
        setReactions(savedState.counts);
      }

      // 댓글 병합
      const localCmts = JSON.parse(localStorage.getItem(cmtLocalKey) || "[]");
      const serverCmts = initialComments || [];
      const map = new Map();
      [...localCmts, ...serverCmts].forEach((c) => map.set(c.id, c));
      setComments(Array.from(map.values()));
    } catch {}
  }, [targetId, initialReactions, initialComments]);

  // 공감 반응 토글 (로컬 즉시 반영 + D1 비동기 동기화)
  const toggleReaction = async (type) => {
    if (reacting) return;
    const isCurrentlyActive = userActiveReactions.has(type);
    const newActive = new Set(userActiveReactions);
    const delta = isCurrentlyActive ? -1 : 1;

    if (isCurrentlyActive) {
      newActive.delete(type);
    } else {
      newActive.add(type);
    }
    const nextCounts = {
      ...reactions,
      [type]: Math.max(0, (reactions[type] || 0) + delta),
    };
    let previous;
    try {
      previous = localStorage.getItem(reactStateKey);
      localStorage.setItem(reactStateKey, JSON.stringify({ active: Array.from(newActive), counts: nextCounts }));
    } catch {
      onToast("반응을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.");
      return;
    }
    setReacting(true);
    try {
      const response = await fetch("/api/reactions", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetId, year: item.year, type, delta }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error();
      const counts = { ...nextCounts, ...result.counts };
      setUserActiveReactions(newActive);
      setReactions(counts);
      onCommunityUpdate?.({ reactions: counts });
      try { localStorage.setItem(reactStateKey, JSON.stringify({ active: Array.from(newActive), counts })); } catch {}
    } catch {
      try { if (previous === null) localStorage.removeItem(reactStateKey); else localStorage.setItem(reactStateKey, previous); } catch {}
      onToast("반응을 저장하지 못했어요. 다시 시도해 주세요.");
    } finally { setReacting(false); }
  };

  // 댓글 등록 (로컬 즉시 반영 + D1 비동기 저장)
  const submitComment = async (e) => {
    e.preventDefault();
    const content = newComment.trim();
    if (!content) return;
    if (!/^\d{4}$/.test(password)) {
      onToast("삭제용 4자리 숫자 비밀번호를 입력해 주세요.");
      return;
    }

    setSubmitting(true);
    const finalAuthor = author.trim() || "익명의 시간여행자";
    try {
      localStorage.setItem("chueok_nickname", finalAuthor);
    } catch {}

    try {
      const response = await fetch("/api/comments", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetId, year: item.year, content, author: finalAuthor, password }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok || !result.comment?.id) throw new Error(result?.error || "등록 실패");
      setComments((prev) => {
        const next = [result.comment, ...prev.filter((c) => c.id !== result.comment.id)];
        try { localStorage.setItem(cmtLocalKey, JSON.stringify(next)); } catch {}
        return next;
      });
      onCommunityUpdate?.({ comment: result.comment });
      setNewComment("");
      setPassword("");
      onToast("이야기를 남겼어요.");
    } catch (err) {
      onToast(err.message || "이야기를 저장하지 못했어요. 다시 시도해 주세요.");
    } finally { setSubmitting(false); }
  };

  // 댓글 삭제 처리
  const handleDeleteComment = async (commentId) => {
    if (deletingBusy) return;
    setDeletingBusy(true);

    try {
      const response = await fetch(`/api/comments?id=${encodeURIComponent(commentId)}&password=${encodeURIComponent(delPassword)}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: commentId, password: delPassword }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) {
        throw new Error(result.error || "비밀번호가 일치하지 않습니다.");
      }

      setComments((prev) => {
        const next = prev.filter((c) => c.id !== commentId);
        try { localStorage.setItem(cmtLocalKey, JSON.stringify(next)); } catch {}
        return next;
      });
      setDeletingId(null);
      setDelPassword("");
      onToast("댓글을 삭제했어요.");
      onCommunityUpdate?.({ deletedCommentId: commentId });
    } catch (err) {
      onToast(err.message || "댓글을 삭제하지 못했어요.");
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="card-community" onClick={(e) => e.stopPropagation()}>
      <div className="reaction-bar" aria-label="추억 공감 반응">
        <Button size="sm" className="react-chip like-button" label={`좋아요 ${reactions.like || 0}개`} aria-pressed={userActiveReactions.has("like")} onClick={() => toggleReaction("like")}>
          좋아요{reactions.like > 0 ? ` ${reactions.like}` : ""}
        </Button>
        {REACTION_CONFIG.filter(({ key }) => reactions[key] > 0 || userActiveReactions.has(key)).map(({ key, label }) => (
          <Button key={key} size="sm" className="react-chip" label={label} aria-pressed={userActiveReactions.has(key)} onClick={() => toggleReaction(key)}>
            {label}{reactions[key] > 0 ? ` ${reactions[key]}` : ""}
          </Button>
        ))}
        <div className="reaction-picker-wrap" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpenReactions(false); }} onKeyDown={(e) => { if (e.key === "Escape") { setOpenReactions(false); e.currentTarget.querySelector(".reaction-picker-toggle")?.focus(); e.stopPropagation(); } }}>
          <Button size="sm" variant="ghost" className="reaction-picker-toggle" label="반응 추가" isIconOnly icon={<span aria-hidden="true">＋</span>} aria-expanded={openReactions} onClick={() => setOpenReactions((v) => !v)} />
          {openReactions && <div className="reaction-picker" role="group" aria-label="반응 선택">
            {REACTION_CONFIG.map(({ key, label }) => <Button key={key} size="sm" variant="ghost" label={label} aria-pressed={userActiveReactions.has(key)} onClick={(e) => { e.currentTarget.closest(".reaction-picker-wrap").querySelector(".reaction-picker-toggle").focus(); toggleReaction(key); setOpenReactions(false); }} />)}
          </div>}
        </div>
        <Button size="sm" variant="ghost" className="comment-toggle-btn" label={`이야기${comments.length > 0 ? ` ${comments.length}` : ""}`} aria-expanded={openComments} onClick={() => setOpenComments((v) => !v)} />
      </div>

      {openComments && (
        <div className="comments-section" aria-live="polite">
          <form className="comment-form" onSubmit={submitComment}>
            <div className="comment-input-row">
              <TextInput containerClassName="comment-author-input" label="작성자 닉네임" isLabelHidden placeholder="닉네임(선택)" value={author} onChange={(v) => setAuthor(v.slice(0, 15))} />
              <TextInput containerClassName="comment-pwd-input" type="password" inputMode="numeric" label="댓글 비밀번호 4자리" isLabelHidden placeholder="비밀번호(4자리)" value={password} onChange={(v) => setPassword(v.replace(/[^0-9]/g, "").slice(0, 4))} />
            </div>
            <TextArea containerClassName="comment-textarea" label="추억 이야기 내용" isLabelHidden rows={2} maxLength={400} placeholder="이거 기억나시나요? 그때 우리 동네에서는..." value={newComment} onChange={(v) => setNewComment(v.slice(0, 400))} />
            <Button type="submit" variant="primary" className="comment-submit-btn" label="등록" isDisabled={submitting || !newComment.trim()} />
          </form>

          <div className="comments-list">
            {comments.length === 0 ? (
              <div className="comments-empty">아직 남겨진 이야기가 없어요. 이 시절 기억을 처음으로 적어 주세요.</div>
            ) : (
              comments.map((c) => (
                <div key={c.id} className="comment-bubble">
                  <div className="comment-meta">
                    <span><b>{c.author || "익명의 시간여행자"}</b> <small>{new Date(c.at).toLocaleDateString("ko-KR")}</small></span>
                    <Button size="sm" variant="ghost" className="comment-del-btn" label="삭제" aria-label="댓글 삭제" onClick={() => { setDeletingId(deletingId === c.id ? null : c.id); setDelPassword(""); }} />
                  </div>
                  <p className="comment-content">{c.content}</p>
                  {deletingId === c.id && (
                    <form className="comment-del-form del-form" onSubmit={(e) => { e.preventDefault(); handleDeleteComment(c.id); }}>
                      <TextInput containerClassName="del-pwd-input" type="password" inputMode="numeric" label="삭제용 비밀번호 4자리" isLabelHidden placeholder="비밀번호 4자리" hasAutoFocus value={delPassword} onChange={(v) => setDelPassword(v.replace(/[^0-9]/g, "").slice(0, 4))} />
                      <Button type="submit" variant="destructive" label="확인" isDisabled={deletingBusy} />
                      <Button label="취소" onClick={() => { setDeletingId(null); setDelPassword(""); }} />
                    </form>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
