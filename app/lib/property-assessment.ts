import type { PropertyResearch } from "./research";

export type AssessmentSource = {
  id: string;
  label: string;
  amount: number;
  observed: string;
  url: string | null;
};

export type PropertyAssessment = {
  propertyId: string;
  model: string;
  assessedAt: string;
  evidenceConfidence: string;
  comparableSales: number;
  localPriceIndication?: PropertyResearch["value"];
  summary: string;
  pricing: string;
  dueDiligence: string[];
  sourceIds: string[];
  sources: AssessmentSource[];
};

export type AssessmentResult =
  | { status: "ready"; assessment: PropertyAssessment }
  | { status: "pending" | "unavailable" };

export function removeSourceIdentifiers(text: string, ids: ReadonlySet<string>) {
  const special = (id: string) => id.replace(/[^a-zA-Z0-9-]/g, "\\$&");
  const saleId = [...ids].filter(id=>/^sale-\d+$/.test(id)).map(special).join("|");
  const omitSaleList = saleId ? text.replace(new RegExp(
    `(?:\\s+(?:at|such as|including))?\\s+\\b(?:${saleId})\\b(?:\\s*(?:,\\s*(?:and\\s+)?|and\\s+)\\b(?:${saleId})\\b)+`, "gi"
  ), "") : text;
  return omitSaleList.replace(/ ?\(([^()]+)\)/g, (match, references: string) =>
    references.split(",").every(id => ids.has(id.trim())) ? "" : match,
  ).replace(/\b(?:sale|observation)-\d+\b/gi, id => ids.has(id.toLowerCase()) ? "the linked record" : id)
    .replace(/\s+([.,;])/g, "$1").trim();
}
