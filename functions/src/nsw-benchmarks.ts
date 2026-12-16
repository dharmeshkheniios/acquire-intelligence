import { readSheet, type SheetData } from "read-excel-file/node";
import {
  benchmarkAreas, benchmarkSource, type BenchmarkSnapshot, type MarketBenchmark,
  type Release, type RentBenchmark, type SaleBenchmark,
} from "../../app/lib/market-benchmarks.ts";

const workbookDirectory = "/content/dam/dcj/dcj-website/documents/about-us/families-and-communities-statistics/housing-and-rent-sales/";
const primary = "https://dcj.nsw.gov.au";
const mirror = "https://sheriff.nsw.gov.au";
const reportPaths = [
  benchmarkSource.reportUrl,
  mirror + "/content/dcj/dcj-website" + new URL(benchmarkSource.reportUrl).pathname,
];
const quarterEnds = ["march", "june", "september", "december"];
const quarterLabels = ["Jan–Mar", "Apr–Jun", "Jul–Sep", "Oct–Dec"];
const saleTitles = { total: "All dwellings", "non strata": "Non-strata", strata: "Strata" } as const;
const rentTypes = new Set(["House", "Townhouse", "Flat/Unit"]);
const knownPostcodes = new Set<string>(benchmarkAreas.map(area => area.postcode));
type ReleaseKind = "sale" | "rent";

const text = (value: unknown) => String(value ?? "").trim();

export function workbookRelease(filename: string): Release {
  const match = /^(sales|rent)-tables-(march|june|september|december)-(20\d{2})-quarter\.xlsx$/i.exec(filename);
  if (!match) throw new Error("Unexpected NSW workbook filename.");
  const quarter = quarterEnds.indexOf(match[2].toLowerCase());
  return {
    referencePeriod: `${match[3]}-Q${quarter + 1}`,
    periodLabel: `${quarterLabels[quarter]} ${match[3]}`,
    workbookUrl: primary + workbookDirectory + filename.toLowerCase(),
    worksheet: "Postcode",
  };
}

export function latestWorkbookNames(pages: string[]): Record<ReleaseKind, string> {
  const names = pages.flatMap(page => [...page.matchAll(/href\s*=\s*["'][^"']*?\/((?:sales|rent)-tables-(?:march|june|september|december)-20\d{2}-quarter\.xlsx)(?:[?#][^"']*)?["']/gi)]
    .map(match => match[1].toLowerCase()));
  const latest = (prefix: string) => {
    const candidates = names.filter(name => name.startsWith(prefix));
    const sorted = candidates.sort((left, right) =>
      workbookRelease(right).referencePeriod.localeCompare(workbookRelease(left).referencePeriod));
    if (!sorted.length) throw new Error(`The NSW report does not list a ${prefix} workbook.`);
    return sorted[0];
  };
  return { sale: latest("sales"), rent: latest("rent") };
}

async function governmentResponse(url: string, maxBytes: number) {
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok || !response.body) throw new Error(`NSW publisher returned HTTP ${response.status}.`);
  if (Number(response.headers.get("content-length")) > maxBytes) throw new Error("NSW download exceeds the allowed size.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new Error("NSW download exceeds the allowed size.");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks, size);
}

async function loadWorkbook(release: Release) {
  const path = new URL(release.workbookUrl).pathname;
  try {
    return await governmentResponse(primary + path, 8 * 1024 * 1024);
  } catch {
    return governmentResponse(mirror + path, 8 * 1024 * 1024);
  }
}

function tableRows(rows: SheetData, release: Release, kind: ReleaseKind) {
  const title = rows.slice(0, 10).map(row => text(row[0])).find(value => /^Reporting period:/i.test(value)) ?? "";
  const [year, quarter] = release.referencePeriod.split("-Q");
  if (!title.includes(year) || !title.toLowerCase().includes(quarterEnds[Number(quarter) - 1])) {
    throw new Error("The NSW worksheet period does not match the published filename.");
  }
  const headerIndex = rows.findIndex(row => text(row[0]) === "Postcode");
  const header = rows[headerIndex]?.map(text);
  const valid = kind === "sale"
    ? header?.[3].startsWith("Median Sales Price") && header[3].includes("000") && header[6].startsWith("Sales")
    : header?.[2] === "Number of Bedrooms" && header[4].startsWith("Median Weekly Rent for New Bonds") && header[6].startsWith("New Bonds Lodged");
  if (!valid) throw new Error("The NSW worksheet headers changed.");
  return rows.slice(headerIndex + 1).filter(row => knownPostcodes.has(text(row[0])));
}

function publishedValues(row: SheetData[number], firstColumn: number, multiplier: number) {
  const numbers = row.slice(firstColumn, firstColumn + 3).map(value => Number(text(value).replaceAll(",", "")));
  const countText = text(row[6]).replaceAll(",", "");
  if (text(row[firstColumn + 1]) === "-") return undefined;
  const count = countText === "s" ? null : Number(countText);
  const [first, median, third] = numbers;
  if (numbers.length !== 3 || !numbers.every(n => Number.isFinite(n) && n > 0) || first > median || median > third ||
      (count !== null && (!Number.isInteger(count) || count <= 10))) {
    throw new Error("Unexpected figure or sample count in an NSW postcode row.");
  }
  return { first: first * multiplier, median: median * multiplier, third: third * multiplier, count };
}

function salesFor(rows: SheetData, release: Release): SaleBenchmark[] {
  return rows.flatMap(row => {
    const title = text(row[1]).toLowerCase();
    if (!Object.hasOwn(saleTitles, title)) return [];
    const values = publishedValues(row, 2, 1000);
    if (!values) return [];
    return [{
      ...release, dwellingType: saleTitles[title as keyof typeof saleTitles],
      median: values.median, firstQuartile: values.first, thirdQuartile: values.third, salesCount: values.count,
    }];
  });
}

function rentsFor(rows: SheetData, release: Release): RentBenchmark[] {
  return rows.flatMap(row => {
    const dwellingType = text(row[1]);
    const bedroomText = text(row[2]);
    if (!rentTypes.has(dwellingType) || bedroomText === "Not Specified") return [];
    let bedrooms: RentBenchmark["bedrooms"];
    if (bedroomText === "Total") bedrooms = null;
    else if (bedroomText === "Bedsitter") bedrooms = 0;
    else if (bedroomText === "4 or more Bedrooms") bedrooms = "4+";
    else {
      const match = /^([1-3]) Bedrooms?$/.exec(bedroomText);
      if (!match) return [];
      bedrooms = Number(match[1]);
    }
    const values = publishedValues(row, 3, 1);
    if (!values) return [];
    return [{
      ...release, dwellingType: dwellingType as RentBenchmark["dwellingType"], bedrooms,
      medianWeekly: values.median, firstQuartileWeekly: values.first, thirdQuartileWeekly: values.third, newBondsCount: values.count,
    }];
  });
}

export async function parseNswBenchmarks(
  saleWorkbook: Buffer, saleRelease: Release, rentWorkbook: Buffer, rentRelease: Release,
): Promise<BenchmarkSnapshot> {
  const [saleSheet, rentSheet] = await Promise.all([
    readSheet(saleWorkbook, saleRelease.worksheet),
    readSheet(rentWorkbook, rentRelease.worksheet),
  ]);
  const saleRows = tableRows(saleSheet, saleRelease, "sale");
  const rentRows = tableRows(rentSheet, rentRelease, "rent");
  const results = benchmarkAreas.map<MarketBenchmark>(area => {
    const salesByTitle = salesFor(saleRows.filter(row => text(row[0]) === area.postcode), saleRelease);
    const rentsByDwelling = rentsFor(rentRows.filter(row => text(row[0]) === area.postcode), rentRelease);
    const sale = salesByTitle.find(row => row.dwellingType === "Non-strata");
    const rent = rentsByDwelling.find(row => row.dwellingType === "House" && row.bedrooms === 3);
    if (!sale || !rent || !salesByTitle.some(row => row.dwellingType === "All dwellings")) {
      throw new Error(`Missing headline benchmarks for NSW ${area.postcode}.`);
    }
    return {
      ...area, state: "NSW", geography: "postcode", currency: "AUD", source: benchmarkSource,
      sale, rent, salesByTitle, rentsByDwelling,
    };
  });
  return { checkedAt: null, results };
}

export async function fetchNswBenchmarks() {
  const responses = await Promise.allSettled(reportPaths.map(url => governmentResponse(url, 2 * 1024 * 1024)));
  const pages = responses.flatMap(result => result.status === "fulfilled" ? [result.value.toString("utf8")] : []);
  const names = latestWorkbookNames(pages);
  const saleRelease = workbookRelease(names.sale);
  const rentRelease = workbookRelease(names.rent);
  const [saleWorkbook, rentWorkbook] = await Promise.all([loadWorkbook(saleRelease), loadWorkbook(rentRelease)]);
  const snapshot = await parseNswBenchmarks(saleWorkbook, saleRelease, rentWorkbook, rentRelease);
  return { ...snapshot, checkedAt: new Date().toISOString() };
}
