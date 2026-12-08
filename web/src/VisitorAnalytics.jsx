import { useEffect, useMemo, useState } from "react";

const PERIODS = [7, 30, 90];
const numberFormat = new Intl.NumberFormat("ko-KR");
const regionNames = typeof Intl.DisplayNames === "function"
  ? new Intl.DisplayNames(["ko-KR"], { type: "region" })
  : null;

function dateLabel(value) {
  const date = new Date(`${value}T00:00:00+09:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", timeZone: "Asia/Seoul" }).format(date);
}

function countryLabel(code) {
  if (!code) return "위치 정보 없음";
  try { return regionNames?.of(code) || code; } catch { return code; }
}

const VERDICTS = { human: "사람 (화면을 만짐)", bot: "봇", suspect: "봇 의심 (데이터센터)", unknown: "판단 불가 (반응 없음)" };

function timeLabel(value) {
  return new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Seoul" }).format(new Date(value));
}

function AnalyticsChart({ daily }) {
  const width = 720;
  const height = 260;
  const left = 42;
  const right = 704;
  const top = 20;
  const bottom = 210;
  const max = Math.max(1, ...daily.map((row) => Number(row.visitors) || 0));
  const points = daily.map((row, index) => ({
    ...row,
    x: daily.length < 2 ? (left + right) / 2 : left + (right - left) * index / (daily.length - 1),
    y: bottom - ((Number(row.visitors) || 0) / max) * (bottom - top),
    date: row.visit_date,
  }));
  const line = points.map((point, index) => `${index ? "L" : "M"}${point.x},${point.y}`).join(" ");
  const labels = [points[0], points[Math.floor((points.length - 1) / 2)], points.at(-1)].filter(Boolean);
  const ticks = [...new Set([0, Math.round(max / 2), max])];
  const markers = points.filter((_, index) => points.length <= 31 || index % 7 === 0 || index === points.length - 1);

  return (
    <figure className="visitor-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`선택 기간의 하루 방문자 수 그래프. 총 ${numberFormat.format(daily.reduce((sum, row) => sum + (Number(row.visitors) || 0), 0))}명`}>
        <title>날짜별 하루 방문자 수</title>
        <desc>같은 IP 주소는 한국 시간 기준 하루에 한 번만 집계합니다.</desc>
        {ticks.map((tick) => {
          const y = bottom - (tick / max) * (bottom - top);
          return (
            <g key={tick} className="visitor-chart-grid">
              <line x1={left} x2={right} y1={y} y2={y} />
              <text x={left - 10} y={y + 4} textAnchor="end">{numberFormat.format(Math.round(tick))}</text>
            </g>
          );
        })}
        {points.length > 1 && <path className="visitor-chart-area" d={`${line} L${right},${bottom} L${left},${bottom} Z`} />}
        {points.length > 1 && <path className="visitor-chart-line" d={line} />}
        {markers.map((point) => (
          <circle key={point.date} className="visitor-chart-point" cx={point.x} cy={point.y} r="3.5">
            <title>{dateLabel(point.date)}: {numberFormat.format(Number(point.visitors) || 0)}명</title>
          </circle>
        ))}
        {labels.map((point, index) => (
          <text key={`${point.date}-${index}`} className="visitor-chart-date" x={point.x} y={height - 14} textAnchor={index === 0 ? "start" : index === labels.length - 1 ? "end" : "middle"}>
            {dateLabel(point.date)}
          </text>
        ))}
      </svg>
    </figure>
  );
}

function RankList({ title, rows, labelFor }) {
  const max = Math.max(1, ...rows.map((row) => Number(row.visitors) || 0));
  return (
    <section className="visitor-rank" aria-label={title}>
      <h3>{title}</h3>
      {rows.length ? (
        <ol>
          {rows.slice(0, 6).map((row, index) => {
            const count = Number(row.visitors) || 0;
            return (
              <li key={`${labelFor(row)}-${index}`}>
                <div className="visitor-rank-label"><span>{labelFor(row)}</span><b>{numberFormat.format(count)}</b></div>
                <div className="visitor-rank-track" aria-hidden="true"><span style={{ width: `${Math.max(3, count / max * 100)}%` }} /></div>
              </li>
            );
          })}
        </ol>
      ) : <p className="visitor-empty-small">방문 기록이 쌓이면 표시됩니다</p>}
    </section>
  );
}

export default function VisitorAnalytics({ adminKey }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const visibleData = Number(data?.days) === days ? data : null;
  const visitors = useMemo(() => (visibleData?.daily || []).reduce((sum, row) => sum + (Number(row.visitors) || 0), 0), [visibleData]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    fetch(`/api/visits?days=${days}`, { headers: { "x-admin-key": adminKey }, cache: "no-store" })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.ok || !Array.isArray(result.daily)) throw new Error(result.error || "방문 통계를 불러오지 못했습니다.");
        return result;
      })
      .then((result) => { if (active) setData(result); })
      .catch((err) => { if (active) setError(err.message || "방문 통계를 불러오지 못했습니다."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [adminKey, days]);

  return (
    <section className="visitor-analytics" aria-labelledby="visitor-analytics-title">
      <div className="visitor-analytics-head">
        <div>
          <h2 id="visitor-analytics-title">방문 통계</h2>
          <p>같은 IP는 한국 시간 기준 하루 한 번 집계합니다</p>
        </div>
        <div className="visitor-period" role="group" aria-label="통계 기간">
          {PERIODS.map((period) => (
            <button key={period} type="button" aria-pressed={days === period} onClick={() => setDays(period)}>{period}일</button>
          ))}
        </div>
      </div>

      {error && <div className="visitor-error" role="alert">{error}</div>}

      <div className="visitor-summary">
        <div>
          <span>최근 {days}일 일 방문 합계</span>
          <strong aria-live="polite">{loading && !visibleData ? "—" : numberFormat.format(visitors)}</strong>
          <small>IP 중복을 하루 단위로 제외한 합계</small>
        </div>
        <div className="visitor-summary-note">{visibleData?.daily?.length ? `${visibleData.daily.length}일 기록` : "기록 시작 후 통계가 표시됩니다"}</div>
      </div>

      <div className="visitor-chart-panel">
        <div className="visitor-panel-head">
          <div><h3>하루 방문자</h3><p>날짜별 순 방문자 수</p></div>
          {loading && <span className="visitor-loading" role="status">불러오는 중</span>}
        </div>
        {visibleData?.daily?.some((row) => Number(row.visitors) > 0)
          ? <AnalyticsChart daily={visibleData.daily} />
          : <div className="visitor-chart-empty">{error ? "통계를 다시 불러와 주세요" : "아직 방문 기록이 없습니다"}</div>}
      </div>

      <div className="visitor-rank-grid">
        <RankList title="국가별 방문" rows={visibleData?.countries || []} labelFor={(row) => countryLabel(row.country)} />
        <RankList title="지역별 방문" rows={visibleData?.regions || []} labelFor={(row) => [countryLabel(row.country), row.region].filter(Boolean).join(" · ") || "위치 정보 없음"} />
      </div>
      <div className="visitor-rank-grid">
        <RankList title="사람·봇 구분" rows={Object.entries(visibleData?.verdicts || {}).filter(([, n]) => n > 0).map(([verdict, visitors]) => ({ verdict, visitors }))} labelFor={(row) => VERDICTS[row.verdict]} />
        <RankList title="유입 경로" rows={visibleData?.referrers || []} labelFor={(row) => row.referrer} />
      </div>

      <section className="visitor-rank visitor-log" aria-label="최근 방문 기록">
        <h3>최근 방문 기록 (최대 100건)</h3>
        {visibleData?.visitors?.length ? (
          <div className="visitor-log-scroll" tabIndex={0}>
            <table>
              <thead><tr><th>시각</th><th>구분</th><th>IP</th><th>지역·통신사</th><th>들어온 곳</th><th>첫 화면</th><th>브라우저</th></tr></thead>
              <tbody>
                {visibleData.visitors.map((row) => (
                  <tr key={`${row.first_seen_at}-${row.ip}`}>
                    <td>{timeLabel(row.first_seen_at)}</td>
                    <td>{VERDICTS[row.verdict]}</td>
                    <td>{row.ip}</td>
                    <td>{[row.country && countryLabel(row.country), row.region, row.network].filter(Boolean).join(" · ")}</td>
                    <td>{row.referrer || "직접 접속"}</td>
                    <td>{row.path}</td>
                    <td>{row.user_agent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="visitor-empty-small">상세 기록은 이번 수정이 배포된 뒤부터 쌓입니다</p>}
      </section>
      <p className="visitor-privacy-note">지역과 통신사는 접속 IP로 추정한 값입니다. 사람·봇 구분도 추정입니다. IP를 포함한 상세 기록은 90일 뒤 삭제합니다.</p>
    </section>
  );
}
