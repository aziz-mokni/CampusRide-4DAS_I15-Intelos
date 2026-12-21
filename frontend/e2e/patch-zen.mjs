// Zen's WebDriver BiDi agent refuses browsingContext.create {type:"window"} (hard-coded to apps named
// "Firefox") but allows tabs. Make Playwright open each page as a tab. Idempotent; re-run after npm install.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const pkg = createRequire(import.meta.url).resolve('playwright-core/package.json');
const file = pkg.replace(/package\.json$/, 'lib/coreBundle.js');
const src = readFileSync(file, 'utf8');
const from = 'type: BrowsingContext.CreateType.Window,';
const to = 'type: BrowsingContext.CreateType.Tab,';
if (src.includes(from)) writeFileSync(file, src.replace(from, to));
else if (!src.includes(to)) throw new Error('patch-zen: Playwright internals changed, update e2e/patch-zen.mjs');
