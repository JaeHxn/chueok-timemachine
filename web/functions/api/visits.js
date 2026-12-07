import { communityLimit } from '../../lib/community-limit.js';

const json = (body, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store' },
});

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS site_visitors (
  visit_date TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  country TEXT,
  region TEXT,
  first_seen_at TEXT NOT NULL,
  PRIMARY KEY (visit_date, visitor_hash)
) WITHOUT ROWID`;

function koreaDate(now = new Date()) {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function visitorHash(secret, date, ip) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${date}\0${ip}`));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function authorized(request, env) {
  const supplied = request.headers.get('x-admin-key') || '';
  if (!supplied || supplied.length > 512 || !env.ADMIN_KEY) return false;
  const digest = (value) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const [actual, expected] = await Promise.all([digest(supplied), digest(env.ADMIN_KEY)]);
  const a = new Uint8Array(actual);
  const b = new Uint8Array(expected);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

function dateRange(today, days) {
  const startDate = new Date(`${today}T00:00:00.000Z`);
  startDate.setUTCDate(startDate.getUTCDate() - days + 1);
  const start = startDate.toISOString().slice(0, 10);
  const dates = [];
  for (let offset = 0; offset < days; offset++) {
    const day = new Date(`${start}T00:00:00.000Z`);
    day.setUTCDate(day.getUTCDate() + offset);
    dates.push(day.toISOString().slice(0, 10));
  }
  return { start, dates };
}

export async function onRequestPost({ request, env, data }) {
  if (!env?.DB || !env?.ADMIN_KEY) return json({ ok: false, error: '방문 통계를 사용할 수 없습니다.' }, 503);
  const ip = request.headers.get('cf-connecting-ip');
  if (!ip || ip.length > 128) return json({ ok: false, error: '방문 정보를 확인할 수 없습니다.' }, 400);

  try {
    if (!await communityLimit(request, env, 'visit')) {
      return json({ ok: false, error: '요청이 너무 많습니다.' }, 429);
    }
    const visitDate = koreaDate();
    const hash = await visitorHash(env.ADMIN_KEY, visitDate, ip);
    const cf = request.cf || data?.cf || {};
    await env.DB.prepare(CREATE_TABLE).run();
    await env.DB.prepare(
      'INSERT OR IGNORE INTO site_visitors (visit_date, visitor_hash, country, region, first_seen_at) VALUES (?, ?, ?, ?, ?)',
    ).bind(
      visitDate,
      hash,
      typeof cf.country === 'string' ? cf.country.slice(0, 8) : null,
      typeof cf.region === 'string' ? cf.region.slice(0, 80) : null,
      new Date().toISOString(),
    ).run();
    return json({ ok: true });
  } catch {
    return json({ ok: false, error: '방문 기록을 저장하지 못했습니다.' }, 503);
  }
}

export async function onRequestGet({ request, env }) {
  if (!env?.DB || !env?.ADMIN_KEY) return json({ ok: false, error: '방문 통계를 사용할 수 없습니다.' }, 503);
  try {
    if (!await communityLimit(request, env, 'post_admin')) {
      return json({ ok: false, error: '요청이 너무 많습니다.' }, 429);
    }
    if (!await authorized(request, env)) return json({ ok: false, error: '관리자 비밀번호가 올바르지 않습니다.' }, 401);
    const requestedDays = new URL(request.url).searchParams.get('days') || '30';
    if (!['7', '30', '90'].includes(requestedDays)) {
      return json({ ok: false, error: '기간은 7일, 30일 또는 90일로 선택해 주세요.' }, 400);
    }

    const days = Number(requestedDays);
    const today = koreaDate();
    const { start, dates } = dateRange(today, days);
    await env.DB.prepare(CREATE_TABLE).run();
    const retentionStart = dateRange(today, 90).start;
    await env.DB.prepare('DELETE FROM site_visitors WHERE visit_date < ?').bind(retentionStart).run();
    const [dailyRows, countryRows, regionRows] = await Promise.all([
      env.DB.prepare('SELECT visit_date, COUNT(*) AS visitors FROM site_visitors WHERE visit_date >= ? AND visit_date <= ? GROUP BY visit_date ORDER BY visit_date').bind(start, today).all(),
      env.DB.prepare('SELECT country, COUNT(*) AS visitors FROM site_visitors WHERE visit_date >= ? AND visit_date <= ? AND country IS NOT NULL GROUP BY country ORDER BY visitors DESC, country ASC LIMIT 8').bind(start, today).all(),
      env.DB.prepare('SELECT country, region, COUNT(*) AS visitors FROM site_visitors WHERE visit_date >= ? AND visit_date <= ? AND country IS NOT NULL AND region IS NOT NULL GROUP BY country, region ORDER BY visitors DESC, country ASC, region ASC LIMIT 10').bind(start, today).all(),
    ]);

    const counts = new Map((dailyRows.results || []).map((row) => [row.visit_date, Number(row.visitors) || 0]));
    const daily = dates.map((visit_date) => ({ visit_date, visitors: counts.get(visit_date) || 0 }));
    return json({
      ok: true,
      days,
      total: daily.reduce((sum, row) => sum + row.visitors, 0),
      daily,
      countries: countryRows.results || [],
      regions: regionRows.results || [],
    });
  } catch {
    return json({ ok: false, error: '방문 통계를 불러오지 못했습니다.' }, 503);
  }
}
