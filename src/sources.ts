/**
 * sources.ts — The explorer's senses, as a registry of uniform adapters.
 *
 * Each Source exposes the same shape — `search(query) → SourceHit[]` — so adding
 * a new provider (HAL, arXiv, …) is ~20 lines and `explore()` never changes.
 * Every adapter is SOFT-FAIL: on any error / unexpected payload it returns [],
 * so one flaky API never kills a cycle (the exploration just reads less).
 *
 * All sources here are keyless. Quotas vary; we stay gentle (≤2 hits/source).
 */

import { config } from './config.js';
import {
  ddgSearch,
  fetchPageText,
  openAlexSearch,
  wikiExtract,
  wikiSearch,
} from './web.js';

export type SourceKind = 'wiki' | 'web' | 'paper' | 'book' | 'heritage' | 'data';

export interface SourceHit {
  title: string;
  url: string;
  /** Readable content for the LLM to digest (optional: some sources are link-only). */
  text?: string;
  kind: SourceKind;
  source: string;
}

export interface Source {
  name: string;
  kind: SourceKind;
  lang: 'fr' | 'en' | 'any';
  search(query: string, limit?: number): Promise<SourceHit[]>;
}

// ── Shared fetch helpers (keyless, timeboxed, soft-fail) ─────────────────────

const UA = 'DesirBot/0.1 (personal learning experiment)';
const TIMEOUT = 10_000;

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function getText(url: string): Promise<string> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  }
}

const stripXml = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// ── Adapters ─────────────────────────────────────────────────────────────────

/** Wikipedia: search then pull the article's plain-text extract. */
const wikipedia: Source = {
  name: 'Wikipédia',
  kind: 'wiki',
  lang: 'fr',
  async search(query, limit = 1) {
    const results = await wikiSearch(query, Math.max(1, limit));
    const hits: SourceHit[] = [];
    for (const r of results.slice(0, limit)) {
      const text = await wikiExtract(r.title);
      hits.push({ title: r.title, url: r.url, text: text || undefined, kind: 'wiki', source: 'Wikipédia' });
    }
    return hits;
  },
};

/** Wider web via DuckDuckGo (best-effort; HTML scraping is fragile). */
const web: Source = {
  name: 'Web',
  kind: 'web',
  lang: 'any',
  async search(query, limit = 1) {
    const results = (await ddgSearch(query, 3))
      .filter((r) => !r.url.includes('wikipedia.org'))
      .slice(0, limit);
    const hits: SourceHit[] = [];
    for (const r of results) {
      const text = await fetchPageText(r.url, 3500);
      if (text.length > 300) hits.push({ title: r.title, url: r.url, text, kind: 'web', source: 'Web' });
    }
    return hits;
  },
};

/** OpenAlex: scholarly graph (abstract reconstructed in web.ts). */
const openAlex: Source = {
  name: 'OpenAlex',
  kind: 'paper',
  lang: 'any',
  async search(query, limit = 2) {
    const works = await openAlexSearch(query, limit);
    return works.map((w) => ({
      title: w.title,
      url: w.url,
      text: w.abstract || undefined,
      kind: 'paper' as const,
      source: 'OpenAlex',
    }));
  },
};

/** HAL — French open science archive (Solr JSON). */
const hal: Source = {
  name: 'HAL',
  kind: 'paper',
  lang: 'fr',
  async search(query, limit = 2) {
    const url =
      `https://api.archives-ouvertes.fr/search/?q=${encodeURIComponent(query)}` +
      `&rows=${limit}&fl=title_s,abstract_s,uri_s&wt=json`;
    const data = await getJson<{
      response?: { docs?: { title_s?: string[]; abstract_s?: string[]; uri_s?: string }[] };
    }>(url);
    return (data?.response?.docs ?? [])
      .filter((d) => d.uri_s)
      .map((d) => ({
        title: d.title_s?.[0] ?? 'HAL',
        url: d.uri_s!,
        text: d.abstract_s?.[0],
        kind: 'paper' as const,
        source: 'HAL',
      }));
  },
};

/** arXiv — physics/CS preprints (Atom XML). */
const arxiv: Source = {
  name: 'arXiv',
  kind: 'paper',
  lang: 'en',
  async search(query, limit = 2) {
    const url =
      `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}` +
      `&max_results=${limit}`;
    const xml = await getText(url);
    if (!xml) return [];
    const hits: SourceHit[] = [];
    for (const entry of xml.split('<entry>').slice(1, limit + 1)) {
      const title = (entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '').trim().replace(/\s+/g, ' ');
      const id = (entry.match(/<id>([\s\S]*?)<\/id>/)?.[1] ?? '').trim();
      const summary = (entry.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] ?? '').trim().replace(/\s+/g, ' ');
      if (id.startsWith('http')) hits.push({ title, url: id, text: summary || undefined, kind: 'paper', source: 'arXiv' });
    }
    return hits;
  },
};

/** Crossref — scholarly metadata (JSON; abstracts are JATS XML when present). */
const crossref: Source = {
  name: 'Crossref',
  kind: 'paper',
  lang: 'any',
  async search(query, limit = 2) {
    const url =
      `https://api.crossref.org/works?query=${encodeURIComponent(query)}` +
      `&rows=${limit}&select=title,URL,DOI,abstract`;
    const data = await getJson<{
      message?: { items?: { title?: string[]; URL?: string; DOI?: string; abstract?: string }[] };
    }>(url);
    return (data?.message?.items ?? [])
      .map((it) => ({
        title: it.title?.[0] ?? 'Crossref',
        url: it.URL ?? (it.DOI ? `https://doi.org/${it.DOI}` : ''),
        text: it.abstract ? stripXml(it.abstract) : undefined,
        kind: 'paper' as const,
        source: 'Crossref',
      }))
      .filter((h) => h.url.startsWith('http'));
  },
};

/** Europe PMC — life-sciences literature (JSON, with abstracts in core mode). */
const europePmc: Source = {
  name: 'Europe PMC',
  kind: 'paper',
  lang: 'en',
  async search(query, limit = 2) {
    const url =
      `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}` +
      `&format=json&pageSize=${limit}&resultType=core`;
    const data = await getJson<{
      resultList?: { result?: { title?: string; abstractText?: string; doi?: string; id?: string; source?: string }[] };
    }>(url);
    return (data?.resultList?.result ?? [])
      .map((r) => ({
        title: r.title ?? 'Europe PMC',
        url: r.doi
          ? `https://doi.org/${r.doi}`
          : r.id && r.source
            ? `https://europepmc.org/article/${r.source}/${r.id}`
            : '',
        text: r.abstractText,
        kind: 'paper' as const,
        source: 'Europe PMC',
      }))
      .filter((h) => h.url.startsWith('http'));
  },
};

/** Wikidata — structured entities (label + short description + concept URI). */
const wikidata: Source = {
  name: 'Wikidata',
  kind: 'data',
  lang: 'any',
  async search(query, limit = 2) {
    const lang = config.wikiLang;
    const url =
      `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(query)}` +
      `&language=${lang}&uselang=${lang}&format=json&limit=${limit}&origin=*`;
    const data = await getJson<{
      search?: { label?: string; description?: string; concepturi?: string; url?: string }[];
    }>(url);
    return (data?.search ?? [])
      .map((s) => ({
        title: s.label ?? 'Wikidata',
        url: s.concepturi ?? (s.url ? `https:${s.url}` : ''),
        text: s.description,
        kind: 'data' as const,
        source: 'Wikidata',
      }))
      .filter((h) => h.url.startsWith('http'));
  },
};

/** OpenLibrary — books (title, author, sometimes a first sentence). */
const openLibrary: Source = {
  name: 'OpenLibrary',
  kind: 'book',
  lang: 'any',
  async search(query, limit = 2) {
    const url =
      `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}` +
      `&limit=${limit}&fields=title,key,author_name,first_sentence`;
    const data = await getJson<{
      docs?: { title?: string; key?: string; author_name?: string[]; first_sentence?: string[] }[];
    }>(url);
    return (data?.docs ?? [])
      .map((d) => ({
        title: d.title ? `${d.title}${d.author_name?.[0] ? ` — ${d.author_name[0]}` : ''}` : 'OpenLibrary',
        url: d.key ? `https://openlibrary.org${d.key}` : '',
        text: d.first_sentence?.[0],
        kind: 'book' as const,
        source: 'OpenLibrary',
      }))
      .filter((h) => h.url.startsWith('http'));
  },
};

/** Gallica / BnF — French heritage digitised collections (SRU, Dublin Core XML). */
const gallica: Source = {
  name: 'Gallica',
  kind: 'heritage',
  lang: 'fr',
  async search(query, limit = 2) {
    const cql = encodeURIComponent(`gallica all "${query}"`);
    const url =
      `https://gallica.bnf.fr/SRU?operation=searchRetrieve&version=1.2` +
      `&query=${cql}&maximumRecords=${limit}`;
    const xml = await getText(url);
    if (!xml) return [];
    const hits: SourceHit[] = [];
    for (const rec of xml.split(/<srw:record>|<record>/).slice(1, limit + 1)) {
      const title = (rec.match(/<dc:title>([\s\S]*?)<\/dc:title>/)?.[1] ?? '').trim();
      const ark = rec.match(/https?:\/\/[^\s<"]*ark:\/[^\s<"]+/)?.[0] ?? '';
      if (ark.startsWith('http') && title) hits.push({ title, url: ark, kind: 'heritage', source: 'Gallica' });
    }
    return hits;
  },
};

/**
 * The registry, in text-inclusion priority order (Wikipedia first, then the
 * scholarly sources, then the rest). `explore()` reads from the top of this
 * list until its text budget is full, but collects links from all of them.
 */
export const SOURCES: Source[] = [
  wikipedia,
  openAlex,
  hal,
  arxiv,
  crossref,
  europePmc,
  // `web` (DuckDuckGo) intentionally excluded: HTML scraping is unreliable and
  // returns nothing in practice. The adapter is kept above for easy re-enabling.
  wikidata,
  openLibrary,
  gallica,
];

// Touch `web` so the unused-export lint stays quiet while it sits disabled.
void web;
