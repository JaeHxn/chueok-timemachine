import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as recordVisit, onRequestGet as getVisits } from '../functions/api/visits.js';

// 진짜 SQLite 위에 D1 모양만 얹는다.
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE cheer_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL)');
  const wrap = (sql, args = []) => ({
    bind: (...next) => wrap(sql, next),
    async run() { db.prepare(sql).run(...args); return { success: true }; },
    async first() { return db.prepare(sql).get(...args) ?? null; },
    async all() { return { results: db.prepare(sql).all(...args) }; },
  });
  return { prepare: (sql) => wrap(sql) };
}

const CHROME = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36';

async function visit(env, ip, { ua = CHROME, org = 'SK Broadband', body = {} } = {}) {
  const request = new Request('https://example.com/api/visits', {
    method: 'POST',
    headers: { 'cf-connecting-ip': ip, 'user-agent': ua, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const response = await recordVisit({ request, env, data: { cf: { country: 'KR', region: 'Seoul', asOrganization: org } } });
  assert.equal(response.status, 200);
}

async function stats(env) {
  const request = new Request('https://example.com/api/visits?days=7', {
    headers: { 'cf-connecting-ip': '198.51.100.1', 'x-admin-key': 'k' },
  });
  return (await getVisits({ request, env })).json();
}

test('stores IP, browser, referrer and path, and classifies each visitor', async () => {
  const env = { ADMIN_KEY: 'k', DB: d1() };
  await visit(env, '203.0.113.1', { body: { referrer: 'https://m.search.naver.com/x', path: '/1988' } });
  await visit(env, '203.0.113.1', { body: { interacted: true } });
  await visit(env, '203.0.113.2', { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1)' });
  await visit(env, '203.0.113.3', { org: 'Amazon.com' });
  await visit(env, '203.0.113.4');
  await visit(env, '203.0.113.5', { body: { webdriver: true, interacted: true } });

  const result = await stats(env);
  const by = Object.fromEntries(result.visitors.map((v) => [v.ip, v]));

  assert.equal(by['203.0.113.1'].verdict, 'human');
  assert.equal(by['203.0.113.1'].referrer, 'https://m.search.naver.com/x');
  assert.equal(by['203.0.113.1'].path, '/1988');
  assert.equal(by['203.0.113.1'].user_agent, CHROME);
  assert.equal(by['203.0.113.2'].verdict, 'bot');
  assert.equal(by['203.0.113.3'].verdict, 'suspect');
  assert.equal(by['203.0.113.4'].verdict, 'unknown');
  assert.equal(by['203.0.113.5'].verdict, 'bot');
  assert.deepEqual(result.verdicts, { human: 1, bot: 2, suspect: 1, unknown: 1 });
  assert.deepEqual(result.referrers[0], { referrer: '직접 접속', visitors: 4 });
  assert.equal(result.total, 5);
});

test('removes visitor details older than 90 days when a visit is recorded', async () => {
  const env = { ADMIN_KEY: 'k', DB: d1() };
  await visit(env, '203.0.113.1');
  await env.DB.prepare("UPDATE visit_details SET visit_date = '2000-01-01'").run();
  await visit(env, '203.0.113.2');
  const { results } = await env.DB.prepare('SELECT ip FROM visit_details').all();
  assert.deepEqual(results.map((r) => r.ip), ['203.0.113.2']);
});
