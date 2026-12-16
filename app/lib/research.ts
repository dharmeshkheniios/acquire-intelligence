import type { Property } from "../data";
import type { Sale } from "./interest";

export type AddressRecord = {
  id: string;
  address: string;
  suburb: string;
  state: "NSW";
  postcode: string | null;
  location: { lat: number; lng: number };
  sourceUrl: string;
};
export type PropertyResearch = {
  address: AddressRecord;
  facts: { bedrooms: number; bathrooms: number; landArea: number; dwelling: string; sourceUrl: string | null } | null;
  guide: { amount: number; checkedAt: string; sourceUrl: string | null } | null;
  sales: (Sale & { distanceMetres: number; match: "Close match" | "Context" })[];
  saleSnapshot: string | null;
  value: { low: number; midpoint: number; high: number; confidence: "Limited local evidence"; count: number } | null;
  publishedResaleScenario: number | null;
};
export type PlanningResult = {
  checkedAt: string;
  layers: { name: string; status: "Mapped at address point" | "No match at address point" | "Unavailable"; labels: string[]; sourceUrl: string }[];
};

export function matchSavedAddress(property: Property, record: AddressRecord) {
  const key = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
  return property.id === record.id || (
    key(property.address) === key(record.address) &&
    key(property.city) === key(record.suburb) && key(property.state) === key(record.state)
  );
}

export type DevelopmentInputs = {
  acquisition: number; construction: number; professionalFees: number; contingencyRate: number;
  financeAndHolding: number; sellingRate: number; units: number; salePerUnit: number;
};
export function development(input: DevelopmentInputs) {
  const revenue = input.units * input.salePerUnit;
  const contingency = input.construction * input.contingencyRate / 100;
  const costs = input.acquisition + input.construction + input.professionalFees + contingency + input.financeAndHolding;
  const selling = revenue * input.sellingRate / 100;
  const totalCost = costs + selling;
  return {
    revenue, contingency, totalCost, profit: revenue - totalCost,
    returnOnCost: totalCost ? (revenue - totalCost) / totalCost * 100 : null,
    breakEvenPerUnit: costs / (1 - input.sellingRate / 100) / input.units,
  };
}
export type StressInputs = {
  purchase: number; resale: number; renovation: number; fixedCosts: number; sellingRate: number;
  loan: number; interestRate: number; months: number; monthlyHolding: number;
  saleDrop: number; renovationOverrun: number; extraMonths: number; rateRise: number;
};
export function stressFeasibility(input: StressInputs) {
  function calculate(price: number, repairs: number, months: number, rate: number) {
    const interest = input.loan * rate / 100 * months / 12;
    const holding = input.monthlyHolding * months;
    const selling = price * input.sellingRate / 100;
    const cost = input.purchase + repairs + input.fixedCosts + interest + holding + selling;
    return { price, repairs, interest, holding, selling, cost, profit: price - cost,
      returnOnCost: cost ? (price - cost) / cost * 100 : null,
      breakEven: (cost - selling) / (1 - input.sellingRate / 100) };
  }
  return {
    base: calculate(input.resale, input.renovation, input.months, input.interestRate),
    downside: calculate(input.resale * (1 - input.saleDrop / 100), input.renovation * (1 + input.renovationOverrun / 100),
      input.months + input.extraMonths, input.interestRate + input.rateRise),
  };
}

export const developmentLimits = {
  acquisition: 1e9, construction: 1e9, professionalFees: 1e9, contingencyRate: 100,
  financeAndHolding: 1e9, sellingRate: 99, units: 1000, salePerUnit: 1e9,
} satisfies Record<keyof DevelopmentInputs, number>;

export const stressLimits = {
  purchase: 1e9, resale: 1e9, renovation: 1e9, fixedCosts: 1e9, sellingRate: 99,
  loan: 1e9, interestRate: 50, months: 120, monthlyHolding: 1e7,
  saleDrop: 100, renovationOverrun: 200, extraMonths: 120, rateRise: 50,
} satisfies Record<keyof StressInputs, number>;
