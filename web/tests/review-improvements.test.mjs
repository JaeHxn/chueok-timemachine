import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const items = JSON.parse(fs.readFileSync(path.join(webDir, 'src', 'items.json'), 'utf8'));
const photos = JSON.parse(fs.readFileSync(path.join(webDir, 'src', 'item-photos.json'), 'utf8'));

test('photo records point to a matching published memory', () => {
  const itemKeys = new Set(items.map((item) => `${item.year}|${item.title}`));
  const orphaned = Object.keys(photos).filter((key) => !itemKeys.has(key));

  assert.deepEqual(orphaned, [], `Photo records without matching memories: ${orphaned.slice(0, 10).join(', ')}`);
});

test('featured homepage memories retain their photo records', () => {
  const featured = [
    '현대 포니, 토리노 모터쇼 공개',
    '삼양라면 출시',
    '다마고치',
    '무선호출기 (삐삐)',
    '새우깡',
    '싸이월드 미니홈피',
    '아이폰 3GS 국내 출시',
    '포카칩',
  ];
  const found = featured.map((title) => items.find((item) => item.title === title));
  const missing = found.filter((item) => !item || !photos[`${item.year}|${item.title}`]);

  assert.deepEqual(missing, [], 'Featured homepage memories must have a verified photo mapping');
});
