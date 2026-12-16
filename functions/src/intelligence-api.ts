import { initialProperties } from "../../app/data.ts";
import { locate } from "../../app/lib/interest.ts";
import { development, developmentLimits, stressFeasibility, stressLimits } from "../../app/lib/research.ts";
import { readPropertyResearch, screenPlanning, searchOfficialAddress } from "./property-research.ts";

export class IntelligenceError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

function validatedNumbers<T extends Record<string, number>>(raw: unknown, limits: T) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new IntelligenceError(422, "invalid_inputs", "Send an inputs object.");
  }
  const values = raw as Record<string, unknown>;
  if (Object.keys(values).length !== Object.keys(limits).length) {
    throw new IntelligenceError(422, "invalid_inputs", "Supply every documented input.");
  }
  for (const key of Object.keys(limits)) {
    const value = values[key];
    const minimum = key === "units" ? 1 : 0;
    if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > limits[key] ||
      (key === "units" && !Number.isInteger(value))) {
      throw new IntelligenceError(422, "invalid_inputs", key + " is outside its supported range.");
    }
  }
  return Object.fromEntries(Object.keys(limits).map(k => [k, values[k]])) as Record<keyof T, number>;
}

export async function executeIntelligence(input: Record<string, unknown>) {
  switch (input.action) {
    case "address": {
      if (typeof input.q !== "string" || input.q.length > 120) {
        throw new IntelligenceError(400, "invalid_address", "Enter street number, street and NSW suburb or postcode.");
      }
      return {results:await searchOfficialAddress(input.q)};
    }
    case "property":
    case "planning": {
      if (typeof input.id !== "string" || !/^(AU-\d{2}|NSW-\d{1,12})$/.test(input.id)) {
        throw new IntelligenceError(400,"invalid_id","Choose an NSW address first.");
      }
      const result = input.action === "property" ? await readPropertyResearch(input.id) : await screenPlanning(input.id);
      if (!result) throw new IntelligenceError(404,"address_not_found","Search for and select the address first.");
      return result;
    }
    case "discover": {
      const suburb = typeof input.suburb === "string" ? input.suburb.trim().toLowerCase() : "";
      const budget = input.budget === undefined ? 1e9 : input.budget;
      if (suburb.length > 55 || typeof budget !== "number" || !Number.isFinite(budget) || budget <= 0 || budget > 1e9) {
        throw new IntelligenceError(400,"invalid_criteria","Enter a suburb and a valid budget in AUD.");
      }
      const results = initialProperties.filter(p => p.price <= budget &&
        (!suburb || p.city.toLowerCase() === suburb || locate(p)?.city.toLowerCase() === suburb));
      return {
        source:"Acquire manually researched listing snapshot",
        sort:"Advertised guide, lowest first",
        results:results.sort((a,b) => a.price-b.price).map(p => ({
          id:p.id,address:p.address,suburb:locate(p)?.city ?? p.city,guide:p.price,observedAt:p.date,
          bedrooms:p.beds,
        })),
      };
    }
    case "stress":
      return stressFeasibility(validatedNumbers(input.inputs, stressLimits));
    case "development":
      return development(validatedNumbers(input.inputs, developmentLimits));
    default:
      throw new IntelligenceError(404,"operation_not_found","Choose a supported research operation.");
  }
}
