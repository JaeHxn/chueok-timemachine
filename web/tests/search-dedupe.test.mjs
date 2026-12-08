import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeResults } from '../src/lib/search.js';

test('merges the same memory listed twice and keeps distant years apart', () => {
  const list = [
    { year: 1963, title: '삼양라면' },
    { year: 1963, title: '삼양라면 출시' },
    { year: 1978, title: '진실한 사랑이라면' },
    { year: 1980, title: '진실한 사랑이라면' },
    { year: 1950, title: '넝마주이' },
    { year: 1970, title: '넝마주이' },
  ];
  assert.deepEqual(dedupeResults(list), [list[0], list[2], list[4], list[5]]);
});
