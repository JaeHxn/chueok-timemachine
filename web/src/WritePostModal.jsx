import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TextArea } from "@astryxdesign/core/TextArea";
import { Selector } from "@astryxdesign/core/Selector";
import { Sheet } from "./ui.jsx";
import { checkPostSafety, BAD_WORD_MESSAGE } from "./lib/badwords.js";

const CATS = ["사건·생활상", "먹거리", "놀이·문구", "음악", "TV·영화", "가전·기술", "패션", "유행어·풍속"];

export default function WritePostModal({ defaultYear, onClose, onToast, onPostCreated }) {
  const [year, setYear] = useState(defaultYear || 1997);
  const [month, setMonth] = useState("");
  const [category, setCategory] = useState("사건·생활상");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [password, setPassword] = useState("");
  const [author, setAuthor] = useState(() => {
    try {
      return localStorage.getItem("chueok_nickname") || "";
    } catch {
      return "";
    }
  });
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    const finalAuthor = author.trim() || "익명의 시간여행자";

    if (!(Number(year) >= 1950 && Number(year) <= 2026)) {
      onToast("연도는 1950~2026 사이로 입력해 주세요.");
      return;
    }
    if (!cleanTitle) {
      onToast("사연 제목을 입력해 주세요.");
      return;
    }
    if (!cleanContent) {
      onToast("사연 내용을 적어 주세요.");
      return;
    }
    if (!password || password.length !== 4) {
      onToast("삭제 시 사용할 4자리 숫자 비밀번호를 입력해 주세요.");
      return;
    }

    // 클라이언트단 1차 비속어 & 스팸 실시간 필터링
    const safety = checkPostSafety({
      title: cleanTitle,
      content: cleanContent,
      author: finalAuthor,
    });
    if (!safety.safe) {
      onToast(BAD_WORD_MESSAGE);
      return;
    }

    setSubmitting(true);
    try {
      localStorage.setItem("chueok_nickname", finalAuthor);
    } catch {}

    const payload = {
      year: Number(year),
      month: month ? Number(month) : null,
      category,
      title: cleanTitle,
      content: cleanContent,
      author: finalAuthor,
      password: password.trim(),
    };

    try {
      const response = await fetch("/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok || !result.ok || !result.post?.id) {
        throw new Error(result?.error || "사연을 저장하지 못했습니다.");
      }

      // 로컬 스토리지에 즉시 보존
      try {
        const saved = JSON.parse(localStorage.getItem("chueok_user_posts") || "[]");
        localStorage.setItem(
          "chueok_user_posts",
          JSON.stringify([result.post, ...saved.filter((p) => p.id !== result.post.id)])
        );
      } catch {}

      onPostCreated?.(result.post);
      onToast("사연을 등록했어요. 고맙습니다.");
      onClose();
    } catch (err) {
      onToast(err.message || "사연을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet label="추억 사연 남기기" width={560} onClose={onClose}>
      <form className="post-form-box" onSubmit={handleSubmit} noValidate>
        <h2>나의 추억 사연 남기기</h2>
        <p className="note">내가 겪었던 그 시절 물건, 유행, 동네 이야기를 들려주세요. 욕설, 광고, 연락처가 담긴 글은 등록되지 않아요.</p>
        <div className="form-grid">
          <TextInput label="연도 (1950~2026)" inputMode="numeric" value={String(year)} onChange={(v) => setYear(v.replace(/\D/g, "").slice(0, 4))} isRequired />
          <Selector label="월 (선택)" value={String(month || "0")} onChange={(v) => setMonth(v === "0" ? "" : v)} options={[{ value: "0", label: "연도 전체" }, ...Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}월` }))]} />
          <Selector label="분류" value={category} onChange={setCategory} options={CATS} />
          <TextInput label="작성자 닉네임" placeholder="예: 90년대키즈" value={author} onChange={(v) => setAuthor(v.slice(0, 20))} />
        </div>
        <TextInput label="비밀번호 (삭제용 4자리 숫자)" type="password" inputMode="numeric" placeholder="4자리 숫자" value={password} onChange={(v) => setPassword(v.replace(/[^0-9]/g, "").slice(0, 4))} isRequired />
        <TextInput label="사연 제목" placeholder="예: 초등학교 앞 문방구에서 뽑기 하던 시절" value={title} onChange={(v) => setTitle(v.slice(0, 60))} isRequired />
        <TextArea label="추억 이야기" rows={5} maxLength={1500} placeholder="그때 어떤 일이 있었나요? 어떤 노래를 듣고 어떤 음식을 먹었는지 적어 주세요." value={content} onChange={(v) => setContent(v.slice(0, 1500))} isRequired />
        <div className="post-btn-row">
          <Button type="submit" size="lg" variant="primary" className="primary" label={submitting ? "등록 중..." : "사연 등록"} isDisabled={submitting} />
          <Button size="lg" className="ghost" label="취소" onClick={onClose} />
        </div>
      </form>
    </Sheet>
  );
}
