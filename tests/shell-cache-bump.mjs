/**
 * A change to a file the service worker caches must come with a CACHE_NAME bump
 * in sw.js, or installed devices keep the old file and the Refresh button never
 * turns red (it happened once: shell v515, Nov 25, 2026).
 *
 * Compares the current tree with a base:
 *   node tests/shell-cache-bump.mjs [base-ref]
 * The base defaults to the integration branch on origin, then to HEAD~1.
 * Needs git only: no browser, no server.
 */
import { execFileSync } from 'child_process';
import { readFileSync } from 'fs';

const ROOT = new URL('..', import.meta.url).pathname;
const INTEGRATION = 'origin/claude/milestone-1-customer-file-qv5ybf';

function git(...args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}
function gitOk(...args) {
  try { git(...args); return true; } catch { return false; }
}

const results = [];
function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

// What the worker caches: STATIC_SHELL plus the two documents it stores itself.
function shellFiles(swSource) {
  const list = /const STATIC_SHELL = \[([\s\S]*?)\];/.exec(swSource);
  const files = new Set();
  if (list) for (const m of list[1].matchAll(/'(\/[^']+)'/g)) files.add(m[1].slice(1));
  const docs = /const CLEAN_DOCUMENTS = \[([^\]]*)\]/.exec(swSource);
  const consts = {
    OFFLINE_DOCUMENT: /const OFFLINE_DOCUMENT = '([^']+)'/.exec(swSource),
    DISTRESS_DOCUMENT: /const DISTRESS_DOCUMENT = '([^']+)'/.exec(swSource),
  };
  if (docs) {
    for (const name of docs[1].split(',').map((s) => s.trim()).filter(Boolean)) {
      if (consts[name] && consts[name][1]) files.add(consts[name][1].slice(1));
    }
  }
  files.delete('');
  return files;
}
function cacheName(swSource) {
  const m = /const CACHE_NAME = '([^']+)'/.exec(swSource);
  return m ? m[1] : '';
}

const swNow = readFileSync(ROOT + 'sw.js', 'utf8');
const shell = shellFiles(swNow);
check('sw.js lists a shell to cache', shell.size > 20, `${shell.size} files`);

const wanted = process.argv[2] || '';
const base = [wanted, INTEGRATION, 'HEAD~1'].find((ref) => ref && gitOk('rev-parse', '--verify', ref + '^{commit}'));
if (!base) {
  check('a base to compare against exists', false, 'no base ref found (try passing one)');
} else {
  const mergeBase = gitOk('merge-base', base, 'HEAD') ? git('merge-base', base, 'HEAD').trim() : base;
  const changed = new Set(
    (git('diff', '--name-only', mergeBase).split('\n')) // base to the working tree
      .filter(Boolean),
  );
  const touched = [...shell].filter((file) => changed.has(file));
  const swBase = git('show', mergeBase + ':sw.js');
  const bumped = cacheName(swBase) !== cacheName(swNow);
  console.log(`base ${base} (${mergeBase.slice(0, 8)}): ${changed.size} files changed, ${touched.length} in the cached shell`);
  check(
    'a changed shell file comes with a CACHE_NAME bump',
    touched.length === 0 || bumped,
    touched.length
      ? `${touched.slice(0, 6).join(', ')}${touched.length > 6 ? ` +${touched.length - 6} more` : ''}; CACHE_NAME ${cacheName(swBase)} -> ${cacheName(swNow)}`
      : 'no shell file changed',
  );
}

// SESSION_STATE.md carries the shell line; it must agree with sw.js.
try {
  const state = readFileSync(ROOT + 'SESSION_STATE.md', 'utf8');
  const line = /\| Shell \| `([^`]+)` \|/.exec(state);
  check('SESSION_STATE.md shell line matches sw.js', !!line && line[1] === cacheName(swNow),
    `${line ? line[1] : 'none'} vs ${cacheName(swNow)}`);
} catch {
  check('SESSION_STATE.md is readable', false);
}

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
