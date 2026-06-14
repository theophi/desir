/**
 * probe-sources.ts — Quick health-check of the source registry (sources.ts).
 *
 * Run on a real machine (network required):
 *   npm run probe -- "votre requête"
 *
 * Prints, per source, how many hits it returns and a sample — so you can see at
 * a glance which APIs work for you and flag any whose response shape needs fixing.
 * Purely diagnostic: it never writes anything.
 */

import { SOURCES } from './sources.js';

const query = process.argv.slice(2).join(' ').trim() || 'intelligence artificielle';
console.log(`\n🔎 Probe des sources — requête : « ${query} »\n`);

for (const source of SOURCES) {
  try {
    const hits = await source.search(query, 2);
    const first = hits[0];
    const mark = hits.length > 0 ? '✅' : '⚪';
    const sample = first
      ? ` · ex: « ${first.title.slice(0, 55)} » ${first.text ? '(+ texte)' : '(lien seul)'}\n     ${first.url}`
      : '';
    console.log(`${mark} ${source.name.padEnd(12)} ${hits.length} résultat(s)${sample}`);
  } catch (err) {
    console.log(`❌ ${source.name.padEnd(12)} erreur : ${err instanceof Error ? err.message : String(err)}`);
  }
}
console.log('');
