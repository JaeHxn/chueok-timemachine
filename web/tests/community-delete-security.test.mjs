import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestDelete as deletePost, onRequestPost as createPost } from '../functions/api/posts.js';
import { onRequestDelete as deleteComment, onRequestPost as createComment } from '../functions/api/comments.js';

for (const [name, handler] of [['post', deletePost], ['comment', deleteComment]]) {
  for (const failure of ['missing hash', 'lookup error']) {
    test(`${name}: ${failure} never permits deletion`, async () => {
      let deleted = false;
      const env = { DB: { prepare(sql) { return { bind() { return {
        async first() {
          if (sql.includes('cheer_limits')) return { count: 1 };
          if (failure === 'lookup error' && sql.includes('password_hash')) throw new Error('database error');
          return { id: 'record', password_hash: null };
        },
        async run() { deleted = true; },
      }; } }; } } };
      const request = new Request('https://example.com/api/test', { method: 'DELETE', body: JSON.stringify({ id: 'record', password: '1234' }) });
      const response = await handler({ request, env });
      assert.ok(response.status >= 400);
      assert.equal(deleted, false);
    });
  }
}

for (const [name, handler, payload] of [
  ['post', createPost, { year: 1997, title: '추억', content: '소중한 기억' }],
  ['comment', createComment, { year: 1997, targetId: '1997_추억', content: '소중한 기억' }],
]) {
  test(`${name}: reject missing password without saving`, async () => {
    let saved = false;
    const env = { DB: { prepare(sql) { return { bind() { return {
      async first() { return { count: 1 }; },
      async run() { saved = true; },
    }; } }; } } };
    const request = new Request('https://example.com/api/test', { method: 'POST', body: JSON.stringify(payload) });
    const response = await handler({ request, env });
    assert.equal(response.status, 400);
    assert.equal(saved, false);
  });
  test(`${name}: never save without a password hash on schema failure`, async () => {
    let unprotectedSave = false;
    const env = { DB: { prepare(sql) { return { bind() { return {
      async first() { return { count: 1 }; },
      async run() {
        if (sql.includes('INSERT INTO') && !sql.includes('password_hash')) unprotectedSave = true;
        throw new Error('no such column password_hash');
      },
    }; }, async run() { throw new Error('schema failure'); } }; } } };
    const request = new Request('https://example.com/api/test', { method: 'POST', body: JSON.stringify({ ...payload, password: '1234' }) });
    const response = await handler({ request, env });
    assert.equal(response.status, 503);
    assert.equal(unprotectedSave, false);
  });
}
