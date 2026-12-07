import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost as recordVisit, onRequestGet as getVisits } from '../functions/api/visits.js';

const base = 'https://example.com/api/visits';

function request(method, { ip = '203.0.113.24', key, days } = {}) {
  const url = new URL(base);
  if (days) url.searchParams.set('days', days);
  return new Request(url, {
    method,
    headers: {
      ...(ip ? { 'cf-connecting-ip': ip } : {}),
      ...(key ? { 'x-admin-key': key } : {}),
    },
  });
}

test('visit collection stores only a daily HMAC and deduplicates at the database boundary', async () => {
  const statements = [];
  const values = [];
  const env = {
    ADMIN_KEY: 'test-secret',
    DB: {
      prepare(sql) {
        statements.push(sql);
        if (sql.includes('cheer_limits')) {
          return { bind() { return { async first() { return { count: 1 }; } }; } };
        }
        return {
          bind(...args) { values.push(args); return { async run() { return { success: true }; } }; },
          async run() { return { success: true }; },
        };
      },
    },
  };

  const response = await recordVisit({ request: request('POST'), env, data: { cf: { country: 'KR', region: 'Seoul' } } });

  assert.equal(response.status, 200);
  const responseBody = await response.text();
  assert.equal(JSON.parse(responseBody).ok, true);
  assert.match(statements[1], /CREATE TABLE IF NOT EXISTS site_visitors/);
  assert.match(statements[2], /INSERT OR IGNORE INTO site_visitors/);
  assert.notEqual(values[0][1], '203.0.113.24');
  assert.match(values[0][1], /^[0-9a-f]{64}$/);
  assert.equal(values[0][2], 'KR');
  assert.equal(values[0][3], 'Seoul');
  assert.doesNotMatch(responseBody, /203\.0\.113\.24|visitor_hash/);
});

test('visit collection does not accept requests without Cloudflare client IP', async () => {
  let stored = false;
  const env = { ADMIN_KEY: 'test-secret', DB: { prepare() { return { bind() { return { async run() { stored = true; } }; } }; } } };
  const response = await recordVisit({ request: request('POST', { ip: null }), env, data: { cf: {} } });

  assert.equal(response.status, 400);
  assert.equal(stored, false);
});

test('admin visit statistics require a valid key and expose aggregates only', async () => {
  const sql = [];
  const env = {
    ADMIN_KEY: 'test-secret',
    DB: {
      prepare(query) {
        sql.push(query);
        return {
          bind() {
            return {
              async first() { return { count: 1 }; },
              async all() {
                if (query.includes('GROUP BY visit_date')) return { results: [{ visit_date: '2026-12-07', visitors: 2 }] };
                if (query.includes('GROUP BY country, region')) return { results: [{ country: 'KR', region: 'Seoul', visitors: 2 }] };
                return { results: [{ country: 'KR', visitors: 2 }] };
              },
              async run() { return { success: true }; },
            };
          },
          async run() { return { success: true }; },
        };
      },
    },
  };

  const denied = await getVisits({ request: request('GET'), env });
  assert.equal(denied.status, 401);

  const response = await getVisits({ request: request('GET', { key: 'test-secret', days: '7' }), env });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.ok, true);
  assert.equal(result.days, 7);
  assert.ok(Array.isArray(result.daily));
  assert.equal(result.total, result.daily.reduce((sum, row) => sum + row.visitors, 0));
  assert.deepEqual(result.countries[0], { country: 'KR', visitors: 2 });
  assert.deepEqual(result.regions[0], { country: 'KR', region: 'Seoul', visitors: 2 });
  assert.doesNotMatch(JSON.stringify(result), /visitor_hash|203\.0\.113\.24/);
  assert.ok(sql.some((query) => query.includes('DELETE FROM site_visitors WHERE visit_date < ?')));
  assert.ok(sql.some((query) => query.includes('INSERT INTO cheer_limits')));
});

test('admin visit statistics reject unsupported date ranges', async () => {
  const env = {
    ADMIN_KEY: 'test-secret',
    DB: { prepare(query) { return { bind() { return { async first() { return { count: 1 }; }, async all() { return { results: [] }; } }; } }; } },
  };
  const response = await getVisits({ request: request('GET', { key: 'test-secret', days: '15' }), env });
  assert.equal(response.status, 400);
});
