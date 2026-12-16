import type { Property } from "../../app/data.ts";
import { seedEvidence } from "../../app/lib/evidence.ts";

export function researchPricing(property: Property) {
  const evidence = seedEvidence[property.id] ?? [];
  const listing = evidence.find(item => item.kind === "Listing price" && item.value === property.price);
  const reference = evidence.find(item => item.kind === "Market reference" && item.value === property.arv);
  const sourceUrl = listing?.url ?? /Source: (https:\/\/\S+)$/.exec(property.notes)?.[1] ?? null;
  return {
    listing: { amount: property.price, kind: "advertised_guide", observedAt: property.date, sourceUrl },
    resale: {
      amount: property.arv,
      kind: "scenario_assumption",
      basis: "broad_area_reported_sales",
      sourceUrl: reference?.url ?? null,
    },
    renovationAllowance: property.repairs,
    otherCosts: property.other,
    evidence: evidence.map(({ kind, address, value, date, url, note }) => ({ kind, address, value, date, url, note })),
  } as const;
}
