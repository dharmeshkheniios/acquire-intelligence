export const benchmarkSource = {
  publisher: "NSW Department of Communities and Justice",
  report: "Rent and Sales Report",
  reportUrl: "https://dcj.nsw.gov.au/about-us/families-and-communities-statistics/housing-rent-and-sales/rent-and-sales-report.html",
  license: "CC BY 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
} as const;

export const benchmarkDocument = { collection: "marketBenchmarks", id: "nsw-dcj" } as const;
export const benchmarkOperators = "benchmarkOperators";
export const benchmarkRefreshRequests = "benchmarkRefreshRequests";
export const benchmarkAreas = [
  { locality: "Orange", postcode: "2800" },
  { locality: "Bathurst", postcode: "2795" },
  { locality: "Dubbo", postcode: "2830" },
] as const;

export type Release = {
  referencePeriod: string;
  periodLabel: string;
  workbookUrl: string;
  worksheet: "Postcode";
};

export type SaleBenchmark = Release & {
  dwellingType: "All dwellings" | "Non-strata" | "Strata";
  median: number;
  firstQuartile: number;
  thirdQuartile: number;
  salesCount: number | null;
};

export type RentBenchmark = Release & {
  dwellingType: "House" | "Townhouse" | "Flat/Unit";
  bedrooms: number | "4+" | null;
  medianWeekly: number;
  firstQuartileWeekly: number;
  thirdQuartileWeekly: number;
  newBondsCount: number | null;
};

export type MarketBenchmark = {
  locality: string;
  postcode: string;
  state: "NSW";
  geography: "postcode";
  currency: "AUD";
  source: typeof benchmarkSource;
  sale: SaleBenchmark;
  rent: RentBenchmark;
  salesByTitle: SaleBenchmark[];
  rentsByDwelling: RentBenchmark[];
};

export type BenchmarkSnapshot = {
  checkedAt: string | null;
  refreshedAt?: string | null;
  results: readonly MarketBenchmark[];
};

export function lastBenchmarkRefresh(snapshot: BenchmarkSnapshot) {
  return snapshot.refreshedAt ?? snapshot.checkedAt;
}

export function marketBenchmarkFor(snapshot: BenchmarkSnapshot, city: string, state: string) {
  if (state.trim().toUpperCase() !== "NSW") return undefined;
  const locality = city.trim().toLowerCase();
  return snapshot.results.find(benchmark => benchmark.locality.toLowerCase() === locality);
}

export function rentBenchmarkFor(benchmark: MarketBenchmark, type: string, bedrooms: number) {
  const dwellingType = type === "Single family" ? "House" : type;
  if (!Number.isInteger(bedrooms) || bedrooms < 0) return undefined;
  const bedroomGroup = bedrooms >= 4 ? "4+" : bedrooms;
  return benchmark.rentsByDwelling.find(row => row.dwellingType === dwellingType && row.bedrooms === bedroomGroup);
}
