import assert from 'node:assert/strict';
import { copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
assert.equal(process.argv.length, 3, 'Usage: node scripts/stage-vercel-site.mjs <empty-directory>');
const destination = resolve(process.argv[2]);
assert.ok(lstatSync(destination).isDirectory(), 'Expected an empty staging directory');
assert.equal(readdirSync(destination).length, 0, 'Staging directory must be empty');

// Each upload starts from this allowlist, including the generated public notice.
const files = [
  'index.html', 'vite.config.ts', 'tsconfig.json', 'vercel.json', 'package-lock.json', 'LICENSE', 'NOTICE',
  'src/main.tsx', 'src/AnalyticsConsent.tsx', 'src/Features.tsx',
  'src/Landing.tsx', 'src/LegalPages.tsx', 'src/SiteFooter.tsx', 'src/SiteHeader.tsx',
  'src/featureCatalog.ts', 'src/useInitialAnchor.ts', 'src/PublicPages.tsx',
  'src/normalizeSearch.ts', 'src/demo/example.ts', 'src/demo/examples.ts',
  'src/demo/cases.ts', 'src/demo/drafting.ts', 'src/demo/research.ts', 'src/demo/operations.ts',
  'src/demo/journeys.ts', 'src/demo/JourneyBrowser.tsx', 'src/demo/CabinetViews.tsx', 'src/demo/cabinet.ts',
  'src/demo/Journey.tsx', 'src/demo/journey.css', 'src/demo/journeyData.ts',
  'shared/prebilling.ts', 'shared/matter-fees.ts',
  'shared/context-search.ts', 'shared/workspace-search.ts', 'shared/office-intake.ts', 'shared/questionnaires.ts',
  'src/demo/ExampleViewer.tsx', 'src/demo/example.css',
  'scripts/prerender-site.tsx', 'scripts/public-site-discovery.ts',
  'src/analytics-consent.css', 'src/base.css',
  'src/demo/Workspace.tsx', 'src/demo/Matter.tsx', 'src/demo/Library.tsx',
  'src/demo/Reader.tsx', 'src/demo/data.ts', 'src/demo/workspace.css',
  'src/MatterList.tsx', 'src/DeskSearch.tsx', 'src/MatterBrief.tsx', 'src/desk.css',
  'src/matter-directory.css', 'src/matter-workspace.css',
  'shared/workflows.ts', 'shared/clauses.ts', 'shared/document-template-parts.ts',
  'shared/contract-document-templates.ts', 'shared/litigation-document-templates.ts',
  'shared/advisory-document-templates.ts', 'shared/procedure-document-templates.ts',
  'shared/commercial-document-templates.ts', 'shared/practice-document-templates.ts',
  'src/features.css', 'src/landing.css', 'src/legal.css',
  'public/favicon.svg', 'public/robots.txt', 'public/third-party-notices.txt',
];
for (const image of ['analysis', 'architecture', 'research', 'templates', 'workspace', 'questionnaire', 'agents', 'prebilling']) {
  files.push(`public/landing/${image}.jpg`, `public/landing/${image}.webp`, `public/landing/${image}-720.webp`);
}

function sourceFile(name) {
  const path = join(root, name);
  assert.equal(realpathSync(path), path, `Symlink in public source path: ${name}`);
  assert.ok(lstatSync(path).isFile(), `Expected a regular file: ${name}`);
  return path;
}

for (const name of files) {
  const target = join(destination, name);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(sourceFile(name), target);
}

// CI already type-checked the complete checkout and generated the notices.
// The remote build only bundles the public sources, with its own Vercel settings.
const manifest = JSON.parse(readFileSync(sourceFile('package.json'), 'utf8'));
manifest.scripts = { 'build:site': manifest.scripts['bundle:site'] };
assert.ok(manifest.scripts['build:site'], 'Missing public Vite build command');
writeFileSync(join(destination, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Public deployment sources staged in ${destination}`);
