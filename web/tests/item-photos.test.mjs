import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const photosPath = path.join(webDir, 'src', 'item-photos.json');
const publicDir = path.join(webDir, 'public');

const ALLOWED_LICENSE_RE = /^(CC0|Public domain|PD\b|PD-|CC[- ]BY([- ]SA)?\b|KOGL Type 1|AI 생성 이미지)/i;
const FORBIDDEN_LICENSE_RE = /\b(NC|ND|Fair use|Non-free)\b/i;

function extractTopLevelKeys(rawJson) {
  const keys = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let currentStr = '';
  let expectColonKey = null;

  for (let i = 0; i < rawJson.length; i++) {
    const ch = rawJson[i];
    if (inString) {
      if (escaped) {
        currentStr += ch;
        escaped = false;
      } else if (ch === '\\') {
        currentStr += ch;
        escaped = true;
      } else if (ch === '"') {
        inString = false;
        if (depth === 1) expectColonKey = JSON.parse(`"${currentStr}"`);
      } else {
        currentStr += ch;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      currentStr = '';
      continue;
    }
    if (expectColonKey !== null) {
      if (/\s/.test(ch)) continue;
      if (ch === ':') keys.push(expectColonKey);
      expectColonKey = null;
    }
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
  }
  return keys;
}

function isValidHttpsUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && u.hostname.length > 0;
  } catch {
    return false;
  }
}

function isValidLocalGeneratedAsset(value) {
  if (typeof value !== 'string' || !value.startsWith('/generated/')) return false;
  const rel = value.slice(1);
  return fs.existsSync(path.join(publicDir, rel));
}

function canonicalPage(url) {
  const base = url.split('#')[0].split('?')[0].trim();
  try {
    return decodeURIComponent(base);
  } catch {
    return base;
  }
}

function canonicalThumb(url) {
  const base = url.split('?')[0].trim();
  let decoded = base;
  try {
    decoded = decodeURIComponent(base);
  } catch {
    // keep raw if malformed percent-encoding
  }
  return decoded.replace(/\/thumb\//, '/').replace(/\/\d+px-[^/]+$/, '');
}

test('item-photos.json has no duplicate raw keys, missing fields, invalid URLs, or duplicate canonical sources', () => {
  const raw = fs.readFileSync(photosPath, 'utf8');
  const rawKeys = extractTopLevelKeys(raw);
  const seenRaw = new Set();
  const duplicateKeys = [];
  for (const k of rawKeys) {
    if (seenRaw.has(k)) duplicateKeys.push(k);
    seenRaw.add(k);
  }
  assert.deepEqual(duplicateKeys, [], `Duplicate top-level keys found: ${duplicateKeys.join(', ')}`);

  const photos = JSON.parse(raw);
  const entries = Object.entries(photos);
  assert.ok(entries.length > 0, 'item-photos.json must not be empty');
  assert.equal(rawKeys.length, entries.length, 'Parsed key count must match raw top-level key count');

  const seenPages = new Map();
  const seenThumbs = new Map();

  for (const [key, record] of entries) {
    assert.match(key, /^\d{4}\|.+$/, `Invalid key format: ${key}`);
    assert.equal(typeof record, 'object', `Record must be an object: ${key}`);
    assert.ok(record !== null, `Record must not be null: ${key}`);

    for (const field of ['title', 'thumb', 'page', 'artist', 'license']) {
      assert.equal(typeof record[field], 'string', `Missing or non-string ${field} in ${key}`);
      assert.ok(record[field].trim().length > 0, `Empty ${field} in ${key}`);
    }

    const hasProvenance =
      (typeof record.query === 'string' && record.query.trim().length > 0) ||
      (typeof record.via === 'string' && record.via.trim().length > 0);
    assert.ok(hasProvenance, `Missing query or via metadata in ${key}`);

    assert.ok(
      isValidHttpsUrl(record.thumb) || isValidLocalGeneratedAsset(record.thumb),
      `Invalid thumb URL/asset in ${key}: ${record.thumb}`,
    );
    assert.ok(
      isValidHttpsUrl(record.page) || isValidLocalGeneratedAsset(record.page),
      `Invalid page URL/asset in ${key}: ${record.page}`,
    );
    if (record.via !== undefined) {
      assert.ok(isValidHttpsUrl(record.via), `Invalid via URL in ${key}: ${record.via}`);
    }

    assert.match(record.license, ALLOWED_LICENSE_RE, `Disallowed license in ${key}: ${record.license}`);
    assert.doesNotMatch(record.license, FORBIDDEN_LICENSE_RE, `Restricted license in ${key}: ${record.license}`);

    const cp = canonicalPage(record.page);
    assert.ok(!seenPages.has(cp), `Duplicate canonical page URL (${cp}): ${seenPages.get(cp)} vs ${key}`);
    seenPages.set(cp, key);

    const ct = canonicalThumb(record.thumb);
    assert.ok(!seenThumbs.has(ct), `Duplicate canonical thumb URL (${ct}): ${seenThumbs.get(ct)} vs ${key}`);
    seenThumbs.set(ct, key);
  }
});
