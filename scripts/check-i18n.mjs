#!/usr/bin/env node
/**
 * Fails the build when a locale file drifts from the English source catalog:
 * every key in keys.ts must exist exactly once in each non-English locale, and
 * each translation must keep the same {placeholders} as its source key.
 * (English falls back to the key itself, so it has no message file entries.)
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const keyPattern = /^ {2}'((?:[^'\\]|\\.)*)',$/gm;
const entryPattern = /^ {2}'((?:[^'\\]|\\.)*)': (?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"),$/gm;
const unescape = (value) => value.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\\\/g, '\\');
const placeholders = (value) => {
  const counts = new Map();
  for (const match of value.matchAll(/\{(\w+)\}/g)) {
    counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
  }
  return counts;
};

const catalog = [...fs.readFileSync(path.join(root, 'src/i18n/keys.ts'), 'utf8').matchAll(keyPattern)]
  .map((m) => unescape(m[1]));
const expected = new Set(catalog);
const messagesDir = path.join(root, 'src/i18n/messages');
const localeFiles = fs.readdirSync(messagesDir).filter((f) => f.endsWith('.ts') && f !== 'en.ts');

let failures = 0;
for (const file of localeFiles) {
  const source = fs.readFileSync(path.join(messagesDir, file), 'utf8');
  const entries = [...source.matchAll(entryPattern)].map((m) => [
    unescape(m[1]),
    unescape(m[2] ?? m[3] ?? ''),
  ]);
  const actual = new Set(entries.map(([key]) => key));
  const missing = catalog.filter((key) => !actual.has(key));
  const extra = [...actual].filter((key) => !expected.has(key));
  const duplicate = [...actual].filter(
    (key) => entries.filter(([entryKey]) => entryKey === key).length > 1,
  );
  const values = new Map(entries);
  const placeholderIssues = [];

  for (const key of catalog) {
    const value = values.get(key);
    if (value === undefined) continue;
    const expectedSlots = placeholders(key);
    const actualSlots = placeholders(value);
    const lost = [...expectedSlots].filter(
      ([slot, count]) => (actualSlots.get(slot) ?? 0) < count,
    ).map(([slot]) => slot);
    const added = [...actualSlots].filter(
      ([slot, count]) => (expectedSlots.get(slot) ?? 0) < count,
    ).map(([slot]) => slot);
    if (lost.length || added.length) {
      placeholderIssues.push(
        `${key} -> ${value} (missing: ${lost.join(', ') || 'none'}; extra: ${added.join(', ') || 'none'})`,
      );
    }
  }

  if (missing.length || extra.length || duplicate.length || placeholderIssues.length) {
    failures += 1;
    console.error(`\n${file}:`);
    for (const key of missing) console.error(`  missing: ${key}`);
    for (const key of extra) console.error(`  extra:   ${key}`);
    for (const key of duplicate) console.error(`  duplicate: ${key}`);
    for (const issue of placeholderIssues) console.error(`  placeholder: ${issue}`);
  }
}

if (failures) {
  console.error(`\ni18n check failed for ${failures} locale file(s).`);
  process.exit(1);
}
console.log(`i18n check passed: ${catalog.length} keys across ${localeFiles.length} locales.`);
