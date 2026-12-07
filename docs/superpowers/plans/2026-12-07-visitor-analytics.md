# 관리자 방문 통계 구현 계획

> **For agentic workers:** 이 계획은 사용자가 승인한 단일 기능 범위이며, API와 화면은 파일 소유권을 나눠 병렬 작업한다.

**목표:** Cloudflare Pages 관리자 화면에 한국 시간 기준 IP당 하루 한 번의 익명 방문 집계, 기간별 그래프, 국가·지역 순위를 제공한다.

**구성:** 공개 POST API는 Cloudflare가 제공하는 연결 IP와 `request.cf` 위치만 받아 날짜/IP 조합의 HMAC으로 일일 중복을 제거한다. D1에는 해시·국가·지역·날짜만 저장한다. 관리자 GET API는 기존 `x-admin-key` 검증과 `communityLimit`를 사용해 집계 결과만 반환한다. React 관리자 탭은 기존 사이트의 빨간색 포인트와 차분한 중립 표면을 사용하고 SVG 그래프를 자체 렌더링한다.

**기술:** React, Cloudflare Pages Functions, Cloudflare D1, Web Crypto API, 기존 CSS.

## 제약

- IP 원문, 좌표, 세부 식별 정보는 저장하거나 관리자 응답에 포함하지 않는다.
- 동일 IP는 Asia/Seoul 날짜 기준 사이트 전체에서 하루 한 번만 방문자로 집계한다.
- 통계는 기능 배포 이후부터 누적하며, 페이지 방문 집계 실패가 사이트 이용을 막지 않는다.
- 새 의존성은 추가하지 않는다.

## 작업

1. `web/functions/api/visits.js`와 `web/tests/visitor-analytics.test.mjs`에서 중복 기록, 인증, 기간 검증, 위치 집계를 테스트 우선으로 구현한다.
2. `web/src/VisitorAnalytics.jsx`, `web/src/App.jsx`, `web/src/styles.css`에 접근성 있는 7/30/90일 그래프와 국가·지역 순위를 추가하고 공개 화면 시작 시 수집 API를 한 번 호출한다. 관리자 경로는 집계에서 제외한다.
3. 변경된 API 테스트와 전체 `npm test`, `npm run build`를 확인하고 diff 및 모바일 레이아웃을 검토한다.
