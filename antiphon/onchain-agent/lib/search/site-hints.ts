/** Map common SDG data-source labels to domains for Tavily include_domains. */
const SOURCE_DOMAINS: Record<string, string> = {
  "world bank": "worldbank.org",
  fao: "fao.org",
  fishstat: "fao.org",
  who: "who.int",
  un: "un.org",
  "un women": "data.unwomen.org",
  "un-habitat": "unhabitat.org",
  "un stats": "unstats.un.org",
  oecd: "oecd.org",
  ipcc: "ipcc.ch",
  "global fishing watch": "globalfishingwatch.org",
  gfw: "globalfishingwatch.org",
  noaa: "noaa.gov",
  "global forest watch": "globalforestwatch.org",
  ipbes: "ipbes.net",
  esmap: "esmap.org",
  iea: "iea.org",
  irena: "irena.org",
  wfp: "wfp.org",
  ifpri: "ifpri.org",
  usda: "usda.gov",
  gsma: "gsma.com",
  findex: "worldbank.org",
  dhs: "dhsprogram.com",
  wid: "wid.world",
  "nd-gain": "gain.nd.edu",
  "ocean health": "oceanhealthindex.org",
  "land matrix": "landmatrix.org",
  hansen: "earthengine.google.com",
  umd: "umd.edu",
  sigi: "oecd.org",
};

const SOURCE_KEYS = Object.entries(SOURCE_DOMAINS).sort((a, b) => b[0].length - a[0].length);

export function domainsFromDataSources(dataSources: string[]): string[] {
  const seen = new Set<string>();
  for (const src of dataSources) {
    const lower = src.toLowerCase();
    const matched: string[] = [];
    for (const [key, domain] of SOURCE_KEYS) {
      if (!lower.includes(key) || seen.has(domain)) continue;
      if (matched.some((longer) => longer.includes(key))) continue;
      matched.push(key);
      seen.add(domain);
    }
  }
  return [...seen].slice(0, 4);
}
