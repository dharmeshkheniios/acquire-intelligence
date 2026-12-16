const workbookPath = "https://sheriff.nsw.gov.au/content/dam/dcj/dcj-website/documents/about-us/families-and-communities-statistics/housing-and-rent-sales";

export const benchmarkSource = {
  publisher: "NSW Department of Communities and Justice",
  report: "Rent and Sales Report",
  reportUrl: "https://dcj.nsw.gov.au/about-us/families-and-communities-statistics/housing-rent-and-sales/previous-rent-and-sales-reports.html",
  license: "CC BY 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
} as const;

const saleSeries = {
  dwellingType: "Non-strata",
  referencePeriod: "2026-Q1",
  periodLabel: "Jan–Mar 2026",
  workbookUrl: workbookPath + "/sales-tables-march-2026-quarter.xlsx",
  worksheet: "Postcode",
} as const;

const rentSeries = {
  dwellingType: "House",
  bedrooms: 3,
  referencePeriod: "2026-Q2",
  periodLabel: "Apr–Jun 2026",
  workbookUrl: workbookPath + "/rent-tables-june-2026-quarter.xlsx",
  worksheet: "Postcode",
} as const;

function postcodeBenchmark(
  locality: string,
  postcode: string,
  sale: { median: number; firstQuartile: number; thirdQuartile: number; salesCount: number },
  rent: { medianWeekly: number; firstQuartileWeekly: number; thirdQuartileWeekly: number; newBondsCount: number },
) {
  return {
    locality,
    postcode,
    state: "NSW",
    geography: "postcode",
    currency: "AUD",
    source: benchmarkSource,
    sale: { ...saleSeries, ...sale },
    rent: { ...rentSeries, ...rent },
  } as const;
}

// Verified against the two government Postcode worksheets. Sale amounts are converted from A$ thousands.
export const nswMarketBenchmarks = [
  postcodeBenchmark(
    "Orange", "2800",
    { median: 765_000, firstQuartile: 650_000, thirdQuartile: 878_000, salesCount: 185 },
    { medianWeekly: 570, firstQuartileWeekly: 530, thirdQuartileWeekly: 638, newBondsCount: 178 },
  ),
  postcodeBenchmark(
    "Bathurst", "2795",
    { median: 750_000, firstQuartile: 620_000, thirdQuartile: 875_000, salesCount: 169 },
    { medianWeekly: 560, firstQuartileWeekly: 520, thirdQuartileWeekly: 600, newBondsCount: 119 },
  ),
  postcodeBenchmark(
    "Dubbo", "2830",
    { median: 675_000, firstQuartile: 585_000, thirdQuartile: 755_000, salesCount: 222 },
    { medianWeekly: 550, firstQuartileWeekly: 511, thirdQuartileWeekly: 600, newBondsCount: 158 },
  ),
] as const;

export function marketBenchmarkFor(city: string, state: string) {
  if (state.trim().toUpperCase() !== "NSW") return undefined;
  const locality = city.trim().toLowerCase();
  return nswMarketBenchmarks.find(benchmark => benchmark.locality.toLowerCase() === locality);
}
