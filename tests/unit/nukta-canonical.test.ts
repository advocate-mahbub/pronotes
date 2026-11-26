import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * য়, ড়, ঢ় are written as one character each everywhere in ProNotes' own text (owner's rule; decisions.md 142).
 * The decomposed form (য/ড/ঢ + ়) may stay only where it is the point: code that turns it into the single
 * character, data matched against what people type, and tests that feed it in on purpose.
 */
const ROOT = path.resolve(__dirname, '../..');
const DIRS = ['src', 'apps-site', 'worker', 'docs', 'tools', 'public'];
const ALLOWED = new Set(['tools/gen-golden.mjs', 'tools/build-laws-index.mjs', 'tools/golden-cases.json', 'apps-site/laws/laws-aliases.json', 'apps-site/laws/laws-cats.json']);
const BROKEN = /[যডঢ]়/;

function* files(dir: string): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else if (/\.(ts|tsx|js|mjs|json|md|html|css|webmanifest|txt)$/.test(e.name)) yield p;
  }
}

describe('য়/ড়/ঢ় as one character in ProNotes\' own text', () => {
  it('no decomposed য় ড় ঢ় outside the files that need them', () => {
    const bad: string[] = [];
    for (const d of DIRS) {
      const abs = path.join(ROOT, d);
      if (!fs.existsSync(abs)) continue;
      for (const f of files(abs)) {
        const rel = path.relative(ROOT, f).split(path.sep).join('/');
        if (ALLOWED.has(rel)) continue;
        const lines = fs.readFileSync(f, 'utf8').split('\n');
        lines.forEach((l, i) => { if (BROKEN.test(l)) bad.push(`${rel}:${i + 1}`); });
      }
    }
    expect(bad).toEqual([]);
  });
});
