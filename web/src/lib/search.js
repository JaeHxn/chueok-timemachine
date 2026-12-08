// 같은 추억이 "삼양라면"/"삼양라면 출시"처럼 두 번 실린 경우 앞의 것만 남긴다. 2년 넘게 떨어지면 다른 기록으로 본다.
export function dedupeResults(list) {
  const seen = new Map();
  return list.filter((item) => {
    const key = item.title.toLowerCase().replace(/\s+/g, "").replace(/(출시|발매|등장|개봉|방영)$/, "");
    const years = seen.get(key) ?? [];
    if (years.some((year) => Math.abs(year - item.year) <= 2)) return false;
    seen.set(key, [...years, item.year]);
    return true;
  });
}
