/**
 * web.ts — The agent's senses: how it reads the web.
 *
 * Two complementary sources, both keyless:
 *   - Wikipedia API: reliable, structured, returns clean plain-text extracts.
 *   - DuckDuckGo HTML endpoint: opens the wider web (blogs, articles, docs).
 *     Scraped with a tolerant regex; if DDG blocks us we silently return [].
 *
 * All failures are soft: an unreachable page never kills the exploration
 * loop, it just yields an empty text and the question is abandoned.
 */

import { config } from './config.js';
import type { SearchResult } from './types.js';

const WIKI_UA = 'DesirBot/0.1 (personal learning experiment)';
const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

const FETCH_TIMEOUT_MS = 10_000;

/** Search Wikipedia (language from config) for a natural-language query. */
export async function wikiSearch(query: string, limit = 3): Promise<SearchResult[]> {
  const lang = config.wikiLang;
  const url =
    `https://${lang}.wikipedia.org/w/api.php?action=query&list=search` +
    `&srsearch=${encodeURIComponent(query)}&srlimit=${limit}&format=json&origin=*`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': WIKI_UA },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: { search?: { title: string; snippet?: string }[] };
    };
    return (data.query?.search ?? []).map((s) => ({
      title: s.title,
      url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(s.title.replaceAll(' ', '_'))}`,
      snippet: stripTags(s.snippet ?? ''),
    }));
  } catch {
    return [];
  }
}

/** Fetch the plain-text extract of one Wikipedia article. */
export async function wikiExtract(title: string, maxChars = 5000): Promise<string> {
  const lang = config.wikiLang;
  const url =
    `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts` +
    `&explaintext=1&redirects=1&titles=${encodeURIComponent(title)}&format=json&origin=*`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': WIKI_UA },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return '';
    const data = (await res.json()) as {
      query?: { pages?: Record<string, { extract?: string }> };
    };
    const pages = Object.values(data.query?.pages ?? {});
    return (pages[0]?.extract ?? '').slice(0, maxChars);
  } catch {
    return '';
  }
}

/**
 * Fetch the titles of articles linked from one Wikipedia article.
 * Links are the real semantic topology of knowledge — the "physics"
 * of the word garden (garden.ts).
 *
 * Returns null when the request itself failed (rate limit, network) —
 * callers must distinguish "no links" from "the world refused to answer",
 * otherwise throttling looks like barren soil and the garden starves.
 */
export async function wikiLinks(title: string, limit = 500): Promise<string[] | null> {
  const lang = config.wikiLang;
  const url =
    `https://${lang}.wikipedia.org/w/api.php?action=query&prop=links` +
    `&plnamespace=0&pllimit=${limit}&redirects=1` +
    `&titles=${encodeURIComponent(title)}&format=json&origin=*`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': WIKI_UA },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      query?: { pages?: Record<string, { links?: { title: string }[] }> };
    };
    const pages = Object.values(data.query?.pages ?? {});
    return (pages[0]?.links ?? []).map((l) => l.title);
  } catch {
    return null;
  }
}

/**
 * External reference links of a Wikipedia article — a reliable, keyless bridge
 * to the open web (no search-engine scraping). Returns http(s) URLs.
 */
export async function wikiExtLinks(title: string, limit = 8): Promise<string[]> {
  const lang = config.wikiLang;
  const url =
    `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extlinks` +
    `&ellimit=${limit}&redirects=1&titles=${encodeURIComponent(title)}&format=json&origin=*`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': WIKI_UA },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: { pages?: Record<string, { extlinks?: { '*'?: string; url?: string }[] }> };
    };
    const pages = Object.values(data.query?.pages ?? {});
    return (pages[0]?.extlinks ?? [])
      .map((l) => l.url ?? l['*'] ?? '')
      .filter((u) => u.startsWith('http'));
  } catch {
    return [];
  }
}

export interface ScholarWork {
  title: string;
  url: string;
  abstract: string;
}

interface OpenAlexWork {
  display_name?: string;
  doi?: string;
  id?: string;
  abstract_inverted_index?: Record<string, number[]>;
}

/** OpenAlex stores abstracts as an inverted index {word: [positions]}; rebuild it. */
function reconstructAbstract(inv?: Record<string, number[]>): string {
  if (!inv) return '';
  const words: string[] = [];
  for (const [word, positions] of Object.entries(inv)) {
    for (const p of positions) words[p] = word;
  }
  return words.filter(Boolean).join(' ').slice(0, 2000);
}

/**
 * Search OpenAlex — a keyless scholarly graph (JSON, reliable) — returning works
 * with a readable abstract and a stable clickable URL. Soft-fails to [].
 */
export async function openAlexSearch(query: string, limit = 2): Promise<ScholarWork[]> {
  const url =
    `https://api.openalex.org/works?search=${encodeURIComponent(query)}` +
    `&per-page=${limit}&sort=relevance_score:desc`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': WIKI_UA },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: OpenAlexWork[] };
    return (data.results ?? [])
      .map((w) => ({
        title: w.display_name ?? 'sans titre',
        url: w.doi ?? w.id ?? '',
        abstract: reconstructAbstract(w.abstract_inverted_index),
      }))
      .filter((w) => w.url.startsWith('http'));
  } catch {
    return [];
  }
}

/** Search the wider web through DuckDuckGo's HTML endpoint. */
export async function ddgSearch(query: string, limit = 3): Promise<SearchResult[]> {
  try {
    const res = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
      {
        headers: { 'User-Agent': BROWSER_UA },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      },
    );
    if (!res.ok) return [];
    const html = await res.text();
    const results: SearchResult[] = [];
    const linkRe = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    let m: RegExpExecArray | null;
    while ((m = linkRe.exec(html)) !== null && results.length < limit) {
      let href = m[1];
      // DDG wraps targets as //duckduckgo.com/l/?uddg=<encoded-url>
      const uddg = href.match(/uddg=([^&"]+)/);
      if (uddg) href = decodeURIComponent(uddg[1]);
      const title = stripTags(m[2]).trim();
      if (href.startsWith('http') && title) {
        results.push({ title, url: href, snippet: '' });
      }
    }
    // Fallback: DDG occasionally changes its result markup. If the primary
    // selector found nothing, scan for any link carrying the `uddg=` redirect
    // wrapper — that token uniquely marks an organic result, whatever the class.
    if (results.length === 0) {
      const fallbackRe = /href="([^"]*uddg=[^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
      let fm: RegExpExecArray | null;
      while ((fm = fallbackRe.exec(html)) !== null && results.length < limit) {
        const uddg = fm[1].match(/uddg=([^&"]+)/);
        if (!uddg) continue;
        const href = decodeURIComponent(uddg[1]);
        const title = stripTags(fm[2]).trim();
        if (href.startsWith('http') && title) {
          results.push({ title, url: href, snippet: '' });
        }
      }
    }
    return results;
  } catch {
    return [];
  }
}

/** Fetch any web page and reduce it to readable plain text. */
export async function fetchPageText(url: string, maxChars = 5000): Promise<string> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return '';
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('html') && !contentType.includes('text')) return '';
    const html = await res.text();
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
      .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
      .replace(/<[^>]+>/g, ' ');
    return decodeEntities(text).replace(/\s+/g, ' ').trim().slice(0, maxChars);
  } catch {
    return '';
  }
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, '');
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#\d+;/g, ' ');
}
