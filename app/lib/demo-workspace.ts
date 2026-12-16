import type { Contact, Doc, Property } from "../data";
import type { Evidence, RentalInputs, ResaleInputs, RiskRecord } from "./finance";

import type {Activity} from "./activities";
export type WorkspaceData = {
  activities: Activity[];
  "acquire-au-properties-v1": Property[];
  "acquire-au-watch-v1": string[];
  "acquire-au-contacts-v1": Contact[];
  "acquire-au-docs-v1": Doc[];
  comparison: string[];
  evidence: Record<string, Evidence[]>;
  "resale-models": Record<string, ResaleInputs>;
  "rental-models": Record<string, RentalInputs>;
  risks: Record<string, RiskRecord>;
  strategies: Record<string, string>;
};

const snapshotDate = "2026-12-01";
const propertyDefaults = {
  state: "NSW",
  signal: "Fictional demo property",
  owner: "Demo owner",
  date: snapshotDate,
} as const;
const demoSource = "https://example.com/";

export const demoWorkspace: WorkspaceData = {
  activities: [],
  "acquire-au-properties-v1": [
    {
      ...propertyDefaults,
      id: "DEMO-01", address: "12 Sample Orchard Lane", city: "Orange",
      type: "Single family", beds: 3, baths: 1, sqft: 610,
      price: 455000, arv: 625000, repairs: 45000, other: 53220,
      confidence: "Medium", stage: "Qualified",
      notes: "Fictional renovation opportunity. Compare reviewed sales and test a 10% sale-price decline.",
    },
    {
      ...propertyDefaults,
      id: "DEMO-02", address: "8 Sample Station Walk", city: "Bathurst",
      type: "Townhouse", beds: 2, baths: 2, sqft: 245,
      price: 495000, arv: 580000, repairs: 20000, other: 45000,
      confidence: "Medium", stage: "Under contract",
      notes: "Fictional rental hold. Try changing rent, vacancy and the repayment method.",
    },
    {
      ...propertyDefaults,
      id: "DEMO-03", address: "30 Sample Creek Rise", city: "Dubbo",
      type: "Duplex", beds: 4, baths: 2, sqft: 720,
      price: 620000, arv: 660000, repairs: 35000, other: 51000,
      confidence: "Low", stage: "Offer sent",
      notes: "Fictional deal with a negative resale return and an unresolved flood flag.",
    },
    {
      ...propertyDefaults,
      id: "DEMO-04", address: "4 Sample Mill Close", city: "Orange",
      type: "Single family", beds: 3, baths: 2, sqft: 490,
      price: 370000, arv: 487000, repairs: 25000, other: 36000,
      confidence: "High", stage: "Closed", actualProfit: 42000,
      notes: "Fictional completed deal. Compare the realised result with the projection.",
    },
  ],
  "acquire-au-watch-v1": ["DEMO-01", "DEMO-02"],
  "acquire-au-contacts-v1": [
    {id: "DEMO-C01", name: "Avery Example", role: "Agent", email: "avery@example.com", phone: "", propertyId: "DEMO-01", status: "New"},
    {id: "DEMO-C02", name: "Jordan Example", role: "Contractor", email: "jordan@example.com", phone: "", propertyId: "DEMO-01", status: "Follow-up needed"},
    {id: "DEMO-C03", name: "Morgan Example", role: "Lender", email: "morgan@example.com", phone: "", propertyId: "DEMO-02", status: "Contacted"},
  ],
  "acquire-au-docs-v1": [
    {
      id: "DEMO-D01", name: "Demo renovation estimate.txt", propertyId: "DEMO-01",
      category: "Due diligence", date: snapshotDate, mime: "text/plain",
      content: "FICTIONAL EXAMPLE\nKitchen A$18,000\nBathroom A$12,000\nPainting A$8,000\nContingency A$7,000\nTotal A$45,000\n",
    },
    {
      id: "DEMO-D02", name: "Demo contract checklist.txt", propertyId: "DEMO-02",
      category: "Inspection", date: snapshotDate, mime: "text/plain",
      content: "FICTIONAL EXAMPLE\nReview the title, repair allowance and rental assumptions before closing the demo deal.\n",
    },
    {
      id: "DEMO-D03", name: "Demo settlement summary.txt", propertyId: "DEMO-04",
      category: "Financial", date: snapshotDate, mime: "text/plain",
      content: "FICTIONAL EXAMPLE\nProjected net profit A$56,000\nRealised net profit A$42,000\nVariance -A$14,000\n",
    },
  ],
  comparison: ["DEMO-01", "DEMO-02", "DEMO-03"],
  evidence: {
    "DEMO-01": [
      {id: "DEMO-E01", kind: "Reported sale", address: "Demo comparable A", value: 600000, date: "2026-10-10", url: demoSource, note: "Fictional reviewed sale.", similar: true},
      {id: "DEMO-E02", kind: "Reported sale", address: "Demo comparable B", value: 620000, date: "2026-11-06", url: demoSource, note: "Fictional reviewed sale.", similar: true},
      {id: "DEMO-E03", kind: "Reported sale", address: "Demo comparable C", value: 640000, date: "2026-11-20", url: demoSource, note: "Fictional reviewed sale.", similar: true},
      {id: "DEMO-E04", kind: "Current-value estimate", address: "Demo estimate for 12 Sample Orchard Lane", value: 465000, date: snapshotDate, url: demoSource, note: "Fictional current-value estimate.", similar: false},
    ],
  },
  "resale-models": {
    "DEMO-01": {
      price: 455000, sale: 625000, repairs: 45000, fixedCosts: 24000,
      purchaseRate: 3.4, sellingRate: 2.2, targetRoi: 15,
    },
  },
  "rental-models": {
    "DEMO-02": {
      price: 495000, repairs: 20000, acquisitionCosts: 23000, weeklyRent: 650,
      vacancyWeeks: 4, annualExpenses: 5500, managementRate: 8, depositRate: 20,
      interestRate: 6.25, termYears: 30, loanType: "Principal & interest",
    },
  },
  risks: {
    "DEMO-02": {
      "Title & encumbrances": {status: "No known issue", source: "Demo contract checklist", note: "Fictional example of a completed title review.", date: snapshotDate},
      "Building condition": {status: "Review needed", source: "Demo inspection notes", note: "Confirm the repair allowance.", date: snapshotDate},
    },
    "DEMO-03": {
      Flood: {status: "High risk", source: "Fictional flood review", note: "Test a high-risk item before approving an acquisition.", date: snapshotDate},
    },
  },
  strategies: { "DEMO-02": "Buy & hold" },
};

export function demoStorageKey(uid: string | null, key: keyof WorkspaceData) {
  return `acquire-demo-${uid ?? "local"}-${key}`;
}
