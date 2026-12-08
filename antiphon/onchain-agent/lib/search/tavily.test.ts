import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { prepareTavilyQuery } from "@/lib/search/tavily";
import { domainsFromDataSources } from "@/lib/search/site-hints";

describe("prepareTavilyQuery", () => {
  it("moves years and site filters out of the query Tavily scans", () => {
    const prepared = prepareTavilyQuery(
      "gender equality metrics for 2025 India (site:un.org OR site:data.unwomen.org)",
    );
    assert.equal(prepared.query, "gender equality metrics for India");
    assert.equal(prepared.startDate, "2025-01-01");
    assert.equal(prepared.endDate, "2025-12-31");
    assert.doesNotMatch(prepared.query, /site:|2025/);
  });
});

describe("domainsFromDataSources", () => {
  it("prefers the longer source label over a shorter substring", () => {
    assert.deepEqual(
      domainsFromDataSources(["UN Women Data Hub", "World Bank Gender Portal", "OECD SIGI", "DHS Program"]),
      ["data.unwomen.org", "worldbank.org", "oecd.org", "dhsprogram.com"],
    );
  });
});
