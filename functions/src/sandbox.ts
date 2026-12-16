import { createHash, timingSafeEqual } from "node:crypto";
import { demoWorkspace } from "../../app/lib/demo-workspace.ts";
import { defaultResaleInputs, rental, resale, type RentalInputs, type ResaleInputs } from "../../app/lib/finance.ts";
import { lastBenchmarkRefresh, marketBenchmarkFor, rentBenchmarkFor, type BenchmarkSnapshot } from "../../app/lib/market-benchmarks.ts";
import { bundledBenchmarks } from "../../app/lib/market-benchmarks.seed.ts";

export type SandboxRequest = {
  method: string;
  path: string;
  authorization?: string;
  contentType?: string;
  body?: Uint8Array;
};

const properties = demoWorkspace["acquire-au-properties-v1"];
const meta = { dataset: "acquire-demo-v1", dataOrigin: "synthetic", currency: "AUD" } as const;
const benchmarkMeta = { dataset: "nsw-dcj-postcode-benchmarks", dataOrigin: "government_aggregate", currency: "AUD" } as const;
const tokenPattern = /^[A-Za-z0-9_-]{32,128}$/;
const maxBodyBytes = 16 * 1024;
const money = [0, 1_000_000_000] as const;
type FieldRule = readonly [number, number] | readonly [string, ...string[]];
type ReadBenchmarks = () => Promise<BenchmarkSnapshot>;

const resaleRules = {
  price: money, sale: money, repairs: money, fixedCosts: money,
  purchaseRate: [0, 100], sellingRate: [0, 99.9], targetRoi: [0, 1000],
} as const satisfies Record<keyof ResaleInputs, FieldRule>;
const rentalRules = {
  price: money, repairs: money, acquisitionCosts: money, weeklyRent: money,
  vacancyWeeks: [0, 52], annualExpenses: money, managementRate: [0, 100],
  depositRate: [0, 100], interestRate: [0, 100], termYears: [1, 50],
  loanType: ["Interest only", "Principal & interest"],
} as const satisfies Record<keyof RentalInputs, FieldRule>;

class RequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function json(status: number, body: object, headers: Record<string, string> = {}) {
  return {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers },
    body,
  };
}

function success(data: object) {
  return json(200, { data, meta });
}

function failure(status: number, code: string, message: string, headers?: Record<string, string>) {
  return json(status, { error: { code, message } }, headers);
}

function normalizeAddress(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function search(query: URLSearchParams) {
  const input = query.get("q")?.trim() ?? "";
  const normalized = normalizeAddress(input);
  if (normalized.length < 2 || input.length > 120) {
    throw new RequestError(400, "invalid_query", "Provide an address or suburb in q (2 to 120 characters).");
  }
  const limit = query.get("limit") ?? "10";
  if (!/^\d{1,2}$/.test(limit) || Number(limit) < 1 || Number(limit) > 25) {
    throw new RequestError(400, "invalid_limit", "limit must be an integer from 1 to 25.");
  }
  const words = normalized.split(" ");
  const matches = properties.filter(property => {
    const address = normalizeAddress(`${property.id} ${property.address} ${property.city} ${property.state}`);
    return words.every(word => address.includes(word));
  });
  return success({
    total: matches.length,
    results: matches.slice(0, Number(limit)).map(({ id, address, city, state }) => ({
      id, address, suburb: city, state,
    })),
  });
}

function requireProperty(id: string) {
  const property = properties.find(item => item.id === id.toUpperCase());
  if (!property) throw new RequestError(404, "property_not_found", "The demo property was not found.");
  return property;
}

async function marketBenchmarks(query: URLSearchParams, readBenchmarks: ReadBenchmarks) {
  const postcodes = query.getAll("postcode");
  if (postcodes.length > 1 || (postcodes.length === 1 && !/^\d{4}$/.test(postcodes[0]))) {
    throw new RequestError(400, "invalid_postcode", "Provide a single four-digit postcode.");
  }
  const snapshot = await readBenchmarks();
  const results = postcodes.length ? snapshot.results.filter(item => item.postcode === postcodes[0]) : snapshot.results;
  if (!results.length) throw new RequestError(404, "benchmark_not_found", "No benchmark is available for this postcode.");
  return json(200, {
    data: { results },
    meta: { ...benchmarkMeta, checkedAt: snapshot.checkedAt, refreshedAt: lastBenchmarkRefresh(snapshot) },
  });
}

async function propertyMarketContext(property: ReturnType<typeof requireProperty>, readBenchmarks: ReadBenchmarks) {
  const snapshot = await readBenchmarks();
  const benchmark = marketBenchmarkFor(snapshot, property.city, property.state);
  return {
    marketBenchmark: benchmark ?? null,
    matchedRentBenchmark: benchmark ? rentBenchmarkFor(benchmark, property.type, property.beds) ?? null : null,
    marketBenchmarkCheckedAt: snapshot.checkedAt,
    marketBenchmarkRefreshedAt: lastBenchmarkRefresh(snapshot),
  };
}

async function propertyDetails(id: string, readBenchmarks: ReadBenchmarks) {
  const property = requireProperty(id);
  return success({
    id: property.id,
    address: property.address,
    suburb: property.city,
    state: property.state,
    propertyType: property.type,
    bedrooms: property.beds,
    bathrooms: property.baths,
    landAreaSquareMetres: property.sqft,
    snapshotDate: property.date,
    ...await propertyMarketContext(property, readBenchmarks),
    pricingAssumptions: {
      purchasePrice: property.price,
      resalePrice: property.arv,
      weeklyRent: demoWorkspace["rental-models"][property.id]?.weeklyRent ?? null,
      source: "synthetic_fixture",
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readJson(request: SandboxRequest): Record<string, unknown> {
  if (request.contentType?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new RequestError(415, "unsupported_media_type", "Send a JSON body with Content-Type: application/json.");
  }
  if (!request.body?.length) throw new RequestError(400, "invalid_json", "A JSON request body is required.");
  if (request.body.length > maxBodyBytes) throw new RequestError(413, "body_too_large", "The JSON body exceeds 16 KiB.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(request.body).toString("utf8"));
  } catch {
    throw new RequestError(400, "invalid_json", "The body must be valid JSON.");
  }
  if (!isRecord(parsed)) throw new RequestError(400, "invalid_json", "The body must be a JSON object.");
  return parsed;
}

function scenarioInputs<T extends object>(
  defaults: Partial<T>,
  overrides: Record<string, unknown>,
  rules: Record<keyof T, FieldRule>,
) {
  for (const key of Object.keys(overrides)) {
    if (!Object.hasOwn(rules, key)) {
      throw new RequestError(422, "invalid_assumptions", `Unknown assumption: ${key}.`);
    }
  }
  const inputs: Record<string, unknown> = {};
  const assumptionSources: Record<string, "caller" | "sandbox_default"> = {};
  for (const key of Object.keys(rules) as (keyof T & string)[]) {
    const supplied = Object.hasOwn(overrides, key);
    const value = supplied ? overrides[key] : defaults[key];
    const rule = rules[key];
    const valid = typeof rule[0] === "number"
      ? typeof value === "number" && Number.isFinite(value) && value >= rule[0] && value <= (rule[1] as number)
      : typeof value === "string" && (rule as readonly string[]).includes(value);
    if (!valid) {
      const expected = typeof rule[0] === "number" ? `a number from ${rule[0]} to ${rule[1]}` : rule.join(" or ");
      throw new RequestError(422, "invalid_assumptions", `${key} must be ${expected}.`);
    }
    inputs[key] = value;
    assumptionSources[key] = supplied ? "caller" : "sandbox_default";
  }
  return { inputs: inputs as T, assumptionSources };
}

async function feasibility(request: SandboxRequest, readBenchmarks: ReadBenchmarks) {
  const body = readJson(request);
  if (Object.keys(body).some(key => !["propertyId", "strategy", "assumptions"].includes(key))) {
    throw new RequestError(422, "invalid_scenario", "Use propertyId, strategy and optional assumptions.");
  }
  if (typeof body.propertyId !== "string" || !body.propertyId.trim() || (body.strategy !== "resale" && body.strategy !== "rental")) {
    throw new RequestError(422, "invalid_scenario", "Provide a propertyId and a strategy of resale or rental.");
  }
  const overrides = body.assumptions === undefined ? {} : body.assumptions;
  if (!isRecord(overrides)) throw new RequestError(422, "invalid_assumptions", "assumptions must be a JSON object.");
  const property = requireProperty(body.propertyId);
  const scenario = {
    propertyId: property.id,
    strategy: body.strategy,
    methodology: "assumption_based_scenario",
  };
  if (body.strategy === "resale") {
    const defaults = demoWorkspace["resale-models"][property.id] ?? defaultResaleInputs(property);
    const model = scenarioInputs<ResaleInputs>(defaults, overrides, resaleRules);
    return success({ ...scenario, ...model, ...await propertyMarketContext(property, readBenchmarks), result: resale(model.inputs) });
  }
  const rentals = demoWorkspace["rental-models"];
  const preset = Object.hasOwn(rentals, property.id) ? rentals[property.id] : undefined;
  const defaults: Partial<RentalInputs> = preset ?? {
    price: property.price,
    repairs: property.repairs,
    vacancyWeeks: 4,
    annualExpenses: 5000,
    managementRate: 8,
    depositRate: 20,
    interestRate: 6.5,
    termYears: 30,
    loanType: "Principal & interest",
  };
  const model = scenarioInputs<RentalInputs>(defaults, overrides, rentalRules);
  return success({ ...scenario, ...model, ...await propertyMarketContext(property, readBenchmarks), result: rental(model.inputs) });
}

export async function handleSandboxRequest(
  request: SandboxRequest,
  token: string | undefined,
  readBenchmarks: ReadBenchmarks = async () => bundledBenchmarks,
) {
  if (!token || !tokenPattern.test(token)) {
    return failure(503, "sandbox_unavailable", "Sandbox authentication has not been configured.");
  }
  const supplied = /^Bearer ([A-Za-z0-9_-]{32,128})$/i.exec(request.authorization ?? "")?.[1];
  if (!supplied || !timingSafeEqual(createHash("sha256").update(supplied).digest(), createHash("sha256").update(token).digest())) {
    return failure(401, "unauthorized", "A valid sandbox bearer token is required.", { "WWW-Authenticate": "Bearer" });
  }

  try {
    const url = new URL(request.path, "https://sandbox.invalid");
    const path = url.pathname.replace(/\/$/, "");
    if (path === "/v1/market/benchmarks") {
      return request.method === "GET" ? await marketBenchmarks(url.searchParams, readBenchmarks)
        : failure(405, "method_not_allowed", "Use GET for market benchmarks.", { Allow: "GET" });
    }
    if (path === "/v1/properties/search") {
      return request.method === "GET" ? search(url.searchParams)
        : failure(405, "method_not_allowed", "Use GET for property search.", { Allow: "GET" });
    }
    const details = /^\/v1\/properties\/([A-Za-z0-9-]+)$/.exec(path);
    if (details) {
      return request.method === "GET" ? await propertyDetails(details[1], readBenchmarks)
        : failure(405, "method_not_allowed", "Use GET for property details.", { Allow: "GET" });
    }
    if (path === "/v1/feasibility") {
      return request.method === "POST" ? await feasibility(request, readBenchmarks)
        : failure(405, "method_not_allowed", "Use POST for feasibility.", { Allow: "POST" });
    }
  } catch (error) {
    if (error instanceof RequestError) return failure(error.status, error.code, error.message);
    throw error;
  }
  return failure(404, "route_not_found", "The requested API route was not found.");
}
