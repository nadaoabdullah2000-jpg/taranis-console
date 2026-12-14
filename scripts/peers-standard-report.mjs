#!/usr/bin/env node
/* Check a peers master JSON against the peer record standard (docs/peers-standard.md), offline (14 Dec 2026).
   Usage: node scripts/peers-standard-report.mjs <master.json> <out-dir>
   Writes into <out-dir> (keep it outside this public repository: the reports name funds):
     <name>.standard-report.json  every problem and gap, per peer
     <name>.standard-report.md    the counts, for a person
     <name>.standard.json         the same file with spelling made standard only (trimmed text, "" -> null, standard
                                  enum spelling). No value is filled, estimated or rescaled; the original file is not touched.
   Sends nothing. The database applies the same spelling on the way in (schema-49), so loading either file gives the same result. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const P = createRequire(import.meta.url)('../peers-core.js');

const [file, outDir] = process.argv.slice(2);
if (!file || !outDir) { console.error('Usage: node scripts/peers-standard-report.mjs <master.json> <out-dir>'); process.exit(2); }
const REPO = resolve(fileURLToPath(new URL('..', import.meta.url)));
if (resolve(outDir).toLowerCase().startsWith(REPO.toLowerCase()))
  { console.error('Choose an out-dir outside the repository: the report names funds.'); process.exit(2); }
const m = JSON.parse(readFileSync(file, 'utf8'));
const peers = m.peers || [];

const perPeer = [], problemCount = {}, gapCount = {}, spelling = {};
const std = peers.map(p => {
  const { row, changes } = P.standardize(p);
  for (const c of changes) if (P.ENUMS[c.field]) { const k = c.field + ': "' + c.old + '" -> "' + c.new + '"'; spelling[k] = (spelling[k] || 0) + 1; }
  const { problems, gaps } = P.checkPeer(row);
  for (const x of problems) { const k = x.field + ': ' + x.reason; problemCount[k] = (problemCount[k] || 0) + 1; }
  for (const x of gaps) { const k = x.field + ': ' + x.reason; gapCount[k] = (gapCount[k] || 0) + 1; }
  if (problems.length || gaps.length) perPeer.push({ id: p.id, name: p.name, src: p.src, problems, gaps });
  return row;
});
// fields of the standard the file does not have at all
const NEW = ['iconn_url', 'iconn_comment', 'website_url', 'linkedin_url', 'field_sources'];
const absent = NEW.filter(k => !peers.some(p => p[k] !== undefined && p[k] !== null && p[k] !== ''));
const bySrc = {}; for (const p of peers) bySrc[p.src || 'n/a'] = (bySrc[p.src || 'n/a'] || 0) + 1;

mkdirSync(outDir, { recursive: true });
const stem = basename(file).replace(/\.json$/i, '');
writeFileSync(join(outDir, stem + '.standard.json'), JSON.stringify({ ...m, peers: std }, null, 1));
writeFileSync(join(outDir, stem + '.standard-report.json'), JSON.stringify({ file: basename(file), peers: peers.length, by_src: bySrc,
  spelling_made_standard: spelling, problems: problemCount, gaps: gapCount, fields_absent: absent, per_peer: perPeer }, null, 1));
const table = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => '| ' + k.replace(/\|/g, '/') + ' | ' + n + ' |').join('\n') || '| none | 0 |';
writeFileSync(join(outDir, stem + '.standard-report.md'), `# ${basename(file)} against the peer record standard

${peers.length} peers (${Object.entries(bySrc).map(([k, n]) => k + ' ' + n).join(', ')}). Nothing was sent or written to the database.

## Spelling made standard (in ${stem}.standard.json; no value changed)
| Change | Peers |
|---|---|
${table(spelling)}

## Problems (values the database refuses)
| Field: reason | Peers |
|---|---|
${table(problemCount)}

## Gaps (allowed; a person or Grok Bot fills them from a source, never by estimate)
| Field: reason | Peers |
|---|---|
${table(gapCount)}

## Standard fields the file does not hold yet
${absent.length ? absent.map(k => '- `' + k + '`').join('\n') : 'None.'}
`);
console.log(JSON.stringify({ peers: peers.length, by_src: bySrc, spelling, problems: problemCount, gaps: gapCount, absent }, null, 1));
console.log('Written to ' + outDir);
