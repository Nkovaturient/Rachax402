import type { WebSearchPayload, WebSearchResult } from "./types";

type TavilyResponse = {
  results?: { title?: string; content?: string; url?: string }[];
  error?: string;
};

export type TavilySearchOptions = {
  maxResults?: number;
  includeDomains?: string[];
};

export type PreparedTavilyQuery = {
  query: string;
  startDate?: string;
  endDate?: string;
};

/** Tavily's PII check reads `query` only. Years and site: operators belong in other fields. */
export function prepareTavilyQuery(raw: string): PreparedTavilyQuery {
  const yearRe = /\b(?:19|20)\d{2}\b/g;
  const years = [...raw.matchAll(yearRe)].map((match) => Number(match[0]));
  let query = raw
    .replace(/\(\s*(?:site:\S+\s*(?:OR\s*)?)+\)/gi, " ")
    .replace(/\bsite:\S+/gi, " ")
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, " ")
    .replace(/\b(?:https?:\/\/)?(?:[\w-]+\.)+(?:org|com|gov|int|edu|net|io)\b/gi, " ")
    .replace(/\b(?:19|20)\d{2}\b/g, " ");
  if (years.length > 0) {
    query = query
      .replace(
        /\b(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/gi,
        " ",
      )
      .replace(/\bq[1-4]\b/gi, " ");
  }
  query = query
    .replace(/\b(?:for|in|during|as of)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!query) {
    return { query: raw.replace(/\s+/g, " ").trim() };
  }

  if (years.length === 0) return { query };
  const min = Math.min(...years);
  const max = Math.max(...years);
  return { query, startDate: `${min}-01-01`, endDate: `${max}-12-31` };
}

function isPiiBlock(status: number, text: string): boolean {
  return status === 400 && /pii|query blocked/i.test(text);
}

function toResults(data: TavilyResponse): WebSearchResult[] {
  return (data.results ?? [])
    .map((r) => ({
      title: (r.title ?? "").trim(),
      snippet: (r.content ?? "").trim().slice(0, 400),
      url: (r.url ?? "").trim(),
    }))
    .filter((r) => r.url.length > 0);
}

async function postTavily(
  apiKey: string,
  query: string,
  maxResults: number,
  extra: { includeDomains?: string[]; startDate?: string; endDate?: string },
): Promise<{ ok: true; data: TavilyResponse } | { ok: false; status: number; text: string }> {
  const body: Record<string, unknown> = {
    api_key: apiKey,
    query,
    search_depth: "basic",
    max_results: maxResults,
    include_answer: false,
  };
  if (extra.includeDomains && extra.includeDomains.length > 0) {
    body.include_domains = extra.includeDomains;
  }
  if (extra.startDate) body.start_date = extra.startDate;
  if (extra.endDate) body.end_date = extra.endDate;

  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return { ok: false, status: res.status, text };
  }
  return { ok: true, data: (await res.json()) as TavilyResponse };
}

export async function searchTavily(
  query: string,
  options: TavilySearchOptions = {},
): Promise<WebSearchPayload> {
  const apiKey = process.env.TAVILY_API_KEY;
  const prepared = prepareTavilyQuery(query);
  if (!prepared.query) {
    return { query, ok: false, results: [], error: "Search query is empty." };
  }
  if (!apiKey) {
    return {
      query: prepared.query,
      ok: false,
      results: [],
      error: "TAVILY_API_KEY is not configured.",
    };
  }

  const maxResults = options.maxResults ?? 5;
  const includeDomains = (options.includeDomains ?? []).filter(Boolean).slice(0, 8);

  try {
    let outcome = await postTavily(apiKey, prepared.query, maxResults, {
      includeDomains,
      startDate: prepared.startDate,
      endDate: prepared.endDate,
    });
    const filtered = includeDomains.length > 0 || Boolean(prepared.startDate);
    if (!outcome.ok && filtered && isPiiBlock(outcome.status, outcome.text)) {
      outcome = await postTavily(apiKey, prepared.query, maxResults, {});
    }

    if (!outcome.ok) {
      const text = outcome.text;
      return {
        query: prepared.query,
        ok: false,
        results: [],
        error: `Tavily HTTP ${outcome.status}${text ? `: ${text.slice(0, 500)}` : ""}`,
      };
    }

    const results = toResults(outcome.data);
    return {
      query: prepared.query,
      ok: results.length > 0,
      results,
      ...(results.length === 0 ? { error: "No results returned." } : {}),
    };
  } catch (e) {
    return {
      query: prepared.query,
      ok: false,
      results: [],
      error: e instanceof Error ? e.message : "Search failed",
    };
  }
}
