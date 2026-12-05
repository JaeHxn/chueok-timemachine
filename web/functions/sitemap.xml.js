export function onRequest() {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://chueok-timemachine.pages.dev/</loc></url>
  <url><loc>https://chueok-timemachine.pages.dev/privacy</loc></url>
</urlset>`, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' } });
}
