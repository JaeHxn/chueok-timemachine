import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/sitemap.xml.js';

test('sitemap lists canonical public pages without fabricated modification dates', async () => {
  const response = await onRequest({ request: new Request('https://chueok-timemachine.pages.dev/sitemap.xml') });
  const xml = await response.text();
  assert.deepEqual([...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]), [
    'https://chueok-timemachine.pages.dev/',
    'https://chueok-timemachine.pages.dev/privacy',
  ]);
  assert.doesNotMatch(xml, /<lastmod>/);
});
