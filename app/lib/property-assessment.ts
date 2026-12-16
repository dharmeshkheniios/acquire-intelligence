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
