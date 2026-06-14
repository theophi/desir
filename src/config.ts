/**
 * config.ts — Environment loading (no dotenv dependency: Node >= 20.12
 * ships process.loadEnvFile natively).
 */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

export const config = {
  groq: {
    apiKey: process.env.GROQ_API_KEY ?? '',
    model: process.env.GROQ_MODEL ?? 'llama-3.3-70b-versatile',
  },
  /** Wikipedia/Wikidata language edition used for searches. */
  wikiLang: process.env.WIKI_LANG ?? 'fr',
  /** Language the mind thinks and writes in (its questions, journal, report).
   * Defaults to MIND_LANG, else WIKI_LANG, else French. */
  lang: process.env.MIND_LANG ?? process.env.WIKI_LANG ?? 'fr',
};
