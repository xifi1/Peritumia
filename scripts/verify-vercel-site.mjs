import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { checkMobileConsent, discoverAnalytics, observeAnalytics, sdkSelector } from '../tests/helpers/site-analytics.ts';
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

async function checkInteractivePages(cachedResponses) {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME });
  try {
    let loadedSdk;
    async function openPage() {
      const page = await browser.newPage({ serviceWorkers: 'block' });
      await page.route('**/*', async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const path = url.pathname + url.search;
        const isAppAsset = /^\/assets\/.+\.(?:js|css)$/.test(url.pathname);
        const html = cachedResponses.get(url.pathname);
        // Keep all writes inside Playwright even if the SDK changes endpoints.
        if (req.method() !== 'GET' || url.origin !== deployment.origin || url.pathname.startsWith('//')) return route.abort();
        const taggedSdk = !html && !isAppAsset && req.resourceType() === 'script' &&
          await page.locator(sdkSelector).evaluateAll((tags, href) => tags.some(el => el.src === href), url.href);
        if (!html && !isAppAsset && !taggedSdk) return route.abort();
        const res = html ?? request(path);
        if (taggedSdk) {
          assert.equal(res.status, 200, 'Analytics script did not return HTTP 200');
          assert.match(res.headers, /^content-type:\s*(?:text|application)\/(?:java|ecma)script\b/im);
          assert.ok(res.body.trim(), 'Empty Analytics script');
        }
        await route.fulfill({
          status: res.status,
          contentType: res.headers.match(/^content-type:\s*([^\r\n]+)/im)?.[1],
          body: res.body,
        });
        if (taggedSdk) loadedSdk = url.href;
      });
      return page;
    }
    const demo = await openPage();
    const unexpected = [];
    demo.on('request', req => {
      if (req.method() !== 'GET' || ['fetch', 'xhr', 'websocket', 'ping'].includes(req.resourceType())) {
        unexpected.push(req.resourceType());
      }
    });
    await demo.goto(deployment.origin + '/demo');
    await demo.getByRole('link', {name:'Lire l’analyse', exact:true}).click();
    await demo.getByRole('button', {name:'Pièce n° 7', exact:true}).click();
    await expect(demo.getByRole('dialog').locator('mark')).toContainText('assignation au fond');
    assert.deepEqual(unexpected, [], 'Unexpected network activity in public cabinet');
    await demo.close();
    console.log('OK read-only cabinet opened the cited exhibit without API requests');
    const discovery = await openPage();
    const endpoints = await discoverAnalytics(discovery, deployment.origin);
    await expect.poll(() => loadedSdk).toBe(endpoints.scriptSrc);
    await discovery.close();
    for (const resource of Object.values(endpoints)) {
      const url = new URL(resource);
      assert.equal(url.origin, deployment.origin, 'Expected same-origin Analytics resources');
      assert.ok(!url.pathname.startsWith('//'), 'Invalid Analytics resource path');
    }
    const page = await openPage();
    // Automated visits do not reliably produce a provider page view. Exercise
    // consent against the deployed endpoints with a deterministic client here.
    const calls = await observeAnalytics(page, deployment.origin, endpoints);
    await checkMobileConsent(page, deployment.origin, calls);
    console.log('OK deployed Analytics script loaded after consent; mobile consent verified with a simulated, intercepted view');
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
    cachedResponses.set(path, response);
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
  for (const path of ['/api/status', '/depot', '/legi/README.md', '/peritumia-sources.zip', '/peritumia-sources.zip.sha256', '/page-inconnue']) {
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
  await checkInteractivePages(cachedResponses);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
