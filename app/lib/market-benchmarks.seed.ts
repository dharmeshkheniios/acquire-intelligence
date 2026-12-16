import { benchmarkSource, type BenchmarkSnapshot } from "./market-benchmarks.ts";

// Fallback verified from the NSW DCJ Postcode worksheets. The published Firestore snapshot takes precedence.
const saleRelease = {"referencePeriod":"2026-Q2","periodLabel":"Apr–Jun 2026","workbookUrl":"https://dcj.nsw.gov.au/content/dam/dcj/dcj-website/documents/about-us/families-and-communities-statistics/housing-and-rent-sales/sales-tables-june-2026-quarter.xlsx","worksheet":"Postcode"} as const;
const rentRelease = {"referencePeriod":"2026-Q3","periodLabel":"Jul–Sep 2026","workbookUrl":"https://dcj.nsw.gov.au/content/dam/dcj/dcj-website/documents/about-us/families-and-communities-statistics/housing-and-rent-sales/rent-tables-september-2026-quarter.xlsx","worksheet":"Postcode"} as const;

export const bundledBenchmarks: BenchmarkSnapshot = {
  checkedAt: null,
  results: [
    {
      locality: "Orange", postcode: "2800", state: "NSW", geography: "postcode", currency: "AUD", source: benchmarkSource,
      sale: { ...saleRelease, dwellingType: "Non-strata", median: 775000, firstQuartile: 640000, thirdQuartile: 910000, salesCount: 213 },
      rent: { ...rentRelease, dwellingType: "House", bedrooms: 3, medianWeekly: 580, firstQuartileWeekly: 550, thirdQuartileWeekly: 630, newBondsCount: 173 },
      salesByTitle: [
        { ...saleRelease, dwellingType: "All dwellings", median: 753000, firstQuartile: 596000, thirdQuartile: 890000, salesCount: 230 },
        { ...saleRelease, dwellingType: "Non-strata", median: 775000, firstQuartile: 640000, thirdQuartile: 910000, salesCount: 213 },
        { ...saleRelease, dwellingType: "Strata", median: 475000, firstQuartile: 400000, thirdQuartile: 525000, salesCount: null },
      ],
      rentsByDwelling: [
        { ...rentRelease, dwellingType: "House", bedrooms: null, medianWeekly: 600, firstQuartileWeekly: 530, thirdQuartileWeekly: 688, newBondsCount: 350 },
        { ...rentRelease, dwellingType: "House", bedrooms: 1, medianWeekly: 400, firstQuartileWeekly: 333, thirdQuartileWeekly: 455, newBondsCount: null },
        { ...rentRelease, dwellingType: "House", bedrooms: 2, medianWeekly: 500, firstQuartileWeekly: 480, thirdQuartileWeekly: 530, newBondsCount: 47 },
        { ...rentRelease, dwellingType: "House", bedrooms: 3, medianWeekly: 580, firstQuartileWeekly: 550, thirdQuartileWeekly: 630, newBondsCount: 173 },
        { ...rentRelease, dwellingType: "House", bedrooms: "4+", medianWeekly: 700, firstQuartileWeekly: 650, thirdQuartileWeekly: 800, newBondsCount: 111 },
        { ...rentRelease, dwellingType: "Flat/Unit", bedrooms: null, medianWeekly: 440, firstQuartileWeekly: 400, thirdQuartileWeekly: 500, newBondsCount: 71 },
        { ...rentRelease, dwellingType: "Flat/Unit", bedrooms: 1, medianWeekly: 410, firstQuartileWeekly: 373, thirdQuartileWeekly: 440, newBondsCount: null },
        { ...rentRelease, dwellingType: "Flat/Unit", bedrooms: 2, medianWeekly: 450, firstQuartileWeekly: 413, thirdQuartileWeekly: 500, newBondsCount: 34 },
      ],
    },
    {
      locality: "Bathurst", postcode: "2795", state: "NSW", geography: "postcode", currency: "AUD", source: benchmarkSource,
      sale: { ...saleRelease, dwellingType: "Non-strata", median: 785000, firstQuartile: 650000, thirdQuartile: 910000, salesCount: 189 },
      rent: { ...rentRelease, dwellingType: "House", bedrooms: 3, medianWeekly: 565, firstQuartileWeekly: 530, thirdQuartileWeekly: 600, newBondsCount: 117 },
      salesByTitle: [
        { ...saleRelease, dwellingType: "All dwellings", median: 760000, firstQuartile: 621000, thirdQuartile: 893000, salesCount: 207 },
        { ...saleRelease, dwellingType: "Non-strata", median: 785000, firstQuartile: 650000, thirdQuartile: 910000, salesCount: 189 },
        { ...saleRelease, dwellingType: "Strata", median: 524000, firstQuartile: 440000, thirdQuartile: 583000, salesCount: null },
      ],
      rentsByDwelling: [
        { ...rentRelease, dwellingType: "House", bedrooms: null, medianWeekly: 590, firstQuartileWeekly: 530, thirdQuartileWeekly: 680, newBondsCount: 271 },
        { ...rentRelease, dwellingType: "House", bedrooms: 2, medianWeekly: 480, firstQuartileWeekly: 450, thirdQuartileWeekly: 530, newBondsCount: 44 },
        { ...rentRelease, dwellingType: "House", bedrooms: 3, medianWeekly: 565, firstQuartileWeekly: 530, thirdQuartileWeekly: 600, newBondsCount: 117 },
        { ...rentRelease, dwellingType: "House", bedrooms: "4+", medianWeekly: 700, firstQuartileWeekly: 650, thirdQuartileWeekly: 730, newBondsCount: 101 },
        { ...rentRelease, dwellingType: "Townhouse", bedrooms: null, medianWeekly: 500, firstQuartileWeekly: 460, thirdQuartileWeekly: 540, newBondsCount: null },
        { ...rentRelease, dwellingType: "Flat/Unit", bedrooms: null, medianWeekly: 450, firstQuartileWeekly: 358, thirdQuartileWeekly: 480, newBondsCount: 52 },
        { ...rentRelease, dwellingType: "Flat/Unit", bedrooms: 1, medianWeekly: 350, firstQuartileWeekly: 328, thirdQuartileWeekly: 373, newBondsCount: null },
        { ...rentRelease, dwellingType: "Flat/Unit", bedrooms: 2, medianWeekly: 460, firstQuartileWeekly: 450, thirdQuartileWeekly: 480, newBondsCount: null },
      ],
    },
    {
      locality: "Dubbo", postcode: "2830", state: "NSW", geography: "postcode", currency: "AUD", source: benchmarkSource,
      sale: { ...saleRelease, dwellingType: "Non-strata", median: 719000, firstQuartile: 640000, thirdQuartile: 811000, salesCount: 208 },
      rent: { ...rentRelease, dwellingType: "House", bedrooms: 3, medianWeekly: 550, firstQuartileWeekly: 510, thirdQuartileWeekly: 600, newBondsCount: 183 },
      salesByTitle: [
        { ...saleRelease, dwellingType: "All dwellings", median: 716000, firstQuartile: 620000, thirdQuartile: 810000, salesCount: 213 },
        { ...saleRelease, dwellingType: "Non-strata", median: 719000, firstQuartile: 640000, thirdQuartile: 811000, salesCount: 208 },
      ],
      rentsByDwelling: [
        { ...rentRelease, dwellingType: "House", bedrooms: null, medianWeekly: 580, firstQuartileWeekly: 520, thirdQuartileWeekly: 650, newBondsCount: 411 },
        { ...rentRelease, dwellingType: "House", bedrooms: 2, medianWeekly: 448, firstQuartileWeekly: 400, thirdQuartileWeekly: 490, newBondsCount: 38 },
        { ...rentRelease, dwellingType: "House", bedrooms: 3, medianWeekly: 550, firstQuartileWeekly: 510, thirdQuartileWeekly: 600, newBondsCount: 183 },
        { ...rentRelease, dwellingType: "House", bedrooms: "4+", medianWeekly: 650, firstQuartileWeekly: 600, thirdQuartileWeekly: 695, newBondsCount: 179 },
        { ...rentRelease, dwellingType: "Townhouse", bedrooms: null, medianWeekly: 500, firstQuartileWeekly: 450, thirdQuartileWeekly: 613, newBondsCount: null },
        { ...rentRelease, dwellingType: "Townhouse", bedrooms: 2, medianWeekly: 465, firstQuartileWeekly: 428, thirdQuartileWeekly: 530, newBondsCount: null },
        { ...rentRelease, dwellingType: "Flat/Unit", bedrooms: null, medianWeekly: 393, firstQuartileWeekly: 350, thirdQuartileWeekly: 461, newBondsCount: 56 },
        { ...rentRelease, dwellingType: "Flat/Unit", bedrooms: 1, medianWeekly: 300, firstQuartileWeekly: 275, thirdQuartileWeekly: 380, newBondsCount: null },
        { ...rentRelease, dwellingType: "Flat/Unit", bedrooms: 2, medianWeekly: 400, firstQuartileWeekly: 361, thirdQuartileWeekly: 450, newBondsCount: 38 },
      ],
    },
  ],
};
