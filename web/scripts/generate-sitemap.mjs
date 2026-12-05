import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { onRequest } from '../functions/sitemap.xml.js';

const sitemap = await onRequest().text();
await writeFile(fileURLToPath(new URL('../public/sitemap.xml', import.meta.url)), sitemap, 'utf8');
console.log('sitemap.xml 생성 완료');
