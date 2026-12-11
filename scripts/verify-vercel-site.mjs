import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { checkPublicHtml, checkRobots, checkSitemap, publicPages } from '../tests/helpers/site-indexing.ts';

// Vercel's authenticated curl also works with deployment protection enabled.
// Never print response headers: they may contain authentication cookies.
const deployment = new URL(process.env.DEPLOYMENT_URL);
assert.equal(deployment.protocol, 'https:');
assert.ok(deployment.hostname.endsWith('.vercel.app'));
const dir = mkdtempSync(join(tmpdir(), 'peritumia-site-check-'));
function request(path) {
  const result = spawnSync('vercel', [
    'curl', path, '--deployment', deployment.origin, '--',
    '--silent', '--show-error', '--max-time', '30',
    '--output', join(dir, 'body'), '--dump-header', join(dir, 'headers'),
    '--write-out', '%{http_code}',
  ], { encoding: 'utf8', timeout: 60000 });
  assert.equal(result.status, 0, `Request failed: ${path}`);
  return {
    status: Number(result.stdout.trim()),
    body: readFileSync(join(dir, 'body'), 'utf8'),
    headers: readFileSync(join(dir, 'headers'), 'utf8'),
  };
}

async function checkAnalytics(cachedResponses) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    // Load the deployed application through authenticated GETs. Block telemetry
    // and other network traffic so the check never contributes a page view.
    await page.route('**/*', (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const path = url.pathname + url.search;
      const isAppAsset = /^\/assets\/.+\.(?:js|css)$/.test(url.pathname);
      if (req.method() !== 'GET' || url.origin !== deployment.origin ||
          (path !== '/' && !isAppAsset)) {
        return route.abort();
      }
      const res = cachedResponses.get(path) ?? request(path);
      return route.fulfill({
        status: res.status,
        contentType: res.headers.match(/^content-type:\s*([^\r\n]+)/im)?.[1],
        body: res.body,
      });
    });
    await page.goto(deployment.origin);
    const accept = page.getByRole('button', { name: 'Accepter', exact: true });
    await accept.waitFor();
    const script = page.locator('script[data-sdkn="@vercel/analytics/react"]');
    assert.equal(await script.count(), 0, 'Analytics loaded before consent');
    await accept.click();
    await script.waitFor({ state: 'attached' });
    const src = new URL(await script.evaluate((el) => el.src));
    assert.equal(src.origin, deployment.origin, 'Expected a same-origin Analytics script');
    assert.ok(!src.pathname.startsWith('//'), 'Invalid Analytics script path');
    const res = request(src.pathname + src.search);
    assert.equal(res.status, 200, 'Analytics script did not return HTTP 200');
    assert.match(res.headers, /^content-type:\s*(?:text|application)\/(?:java|ecma)script\b/im, 'Expected Analytics JavaScript');
    assert.ok(res.body.trim(), 'Empty Analytics script');
    console.log('OK Analytics script available after consent');
  } finally {
    await browser.close();
  }
}

try {
  const cachedResponses = new Map();
  for (const page of publicPages) {
    const { path } = page;
    const response = request(path);
    assert.equal(response.status, 200, path);
    checkPublicHtml(response.body, page);
    assert.match(response.headers, /x-content-type-options:\s*nosniff/i, path);
    if (path === '/') cachedResponses.set(path, response);
    console.log(`OK ${path}`);
  }
  for (const [path, target] of [['/demo/', '/demo'], ['/demo.html', '/demo'], ['/index.html', '/']]) {
    const response = request(path);
    assert.equal(response.status, 308, path);
    const location = response.headers.match(/^location:\s*([^\s]+)/im)?.[1];
    assert.ok(location, path);
    assert.equal(new URL(location, deployment).href, new URL(target, deployment).href);
    console.log(`OK ${path} redirects to ${target}`);
  }
  const robots = request('/robots.txt');
  assert.equal(robots.status, 200);
  assert.match(robots.headers, /^content-type:\s*text\/plain\b/im);
  checkRobots(robots.body);
  const sitemap = request('/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.match(sitemap.headers, /^content-type:\s*(?:application|text)\/xml\b/im);
  checkSitemap(sitemap.body);
  console.log('OK robots.txt and sitemap.xml');
  for (const path of ['/app', '/app/', '/app/dossier']) {
    const response = request(path);
    assert.equal(response.status, 307, path);
    assert.match(response.headers, /location:\s*(?:https:\/\/[^/\s]+)?\/#installation\s*$/im, path);
    console.log(`OK ${path} redirects to installation`);
  }
  for (const path of ['/api/status', '/depot', '/legi/README.md', '/page-inconnue']) {
    assert.equal(request(path).status, 404, path);
    console.log(`OK ${path} is not published`);
  }
  const home = cachedResponses.get('/').body;
  const assets = [...home.matchAll(/(?:src|href)="(\/assets\/[^"?#]+\.(?:js|css))"/g)];
  assert.ok(assets.length > 0, 'No bundled assets found');
  for (const [, path] of assets) {
    const response = request(path);
    assert.equal(response.status, 200, path);
    cachedResponses.set(path, response);
    console.log(`OK ${path}`);
  }
  await checkAnalytics(cachedResponses);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
