import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
try {
  let home;
  for (const path of [
    '/', '/fonctionnalites', '/fonctionnalites/', '/demo', '/demo/',
    '/mentions-legales', '/confidentialite', '/licence',
  ]) {
    const response = request(path);
    assert.equal(response.status, 200, path);
    assert.match(response.body, /Peritumia/i, path);
    assert.match(response.headers, /x-content-type-options:\s*nosniff/i, path);
    if (path === '/') home = response.body;
    console.log(`OK ${path}`);
  }
  for (const path of ['/app', '/app/', '/app/dossier']) {
    const response = request(path);
    assert.equal(response.status, 307, path);
    assert.match(response.headers, /location:\s*(?:https:\/\/[^/\s]+)?\/#installation\s*$/im, path);
    console.log(`OK ${path} redirects to installation`);
  }
  for (const path of ['/api/status', '/legi/README.md']) {
    assert.equal(request(path).status, 404, path);
    console.log(`OK ${path} is not published`);
  }
  const assets = [...home.matchAll(/(?:src|href)="(\/assets\/[^"?#]+\.(?:js|css))"/g)];
  assert.ok(assets.length > 0, 'No bundled assets found');
  for (const [, path] of assets) {
    assert.equal(request(path).status, 200, path);
    console.log(`OK ${path}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
