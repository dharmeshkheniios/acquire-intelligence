import assert from "node:assert/strict";
import { test } from "node:test";
import { handleSandboxRequest, type SandboxRequest } from "../functions/src/sandbox.ts";
import { marketBenchmarkFor } from "../app/lib/market-benchmarks.ts";

const token = "test_only_acquire_sandbox_token_00001";
const authorization = `Bearer ${token}`;
const sample = { propertyId: "DEMO-01", strategy: "resale" };

function get(path: string, auth = authorization) {
  return handleSandboxRequest({ method: "GET", path, authorization: auth }, token);
}

function post(input: unknown, extra: Partial<SandboxRequest> = {}) {
  return handleSandboxRequest({
    method: "POST", path: "/v1/feasibility", authorization,
    contentType: "application/json", body: Buffer.from(JSON.stringify(input)), ...extra,
  }, token);
}

test("the sandbox fails closed and applies bearer authentication to all routes", () => {
  for (const path of ["/v1/properties/search?q=Orange", "/v1/properties/DEMO-01", "/v1/feasibility", "/v1/market/benchmarks"]) {
    const response = get(path, "");
    assert.equal(response.status, 401);
    assert.deepEqual(response.body, { error: { code: "unauthorized", message: "A valid sandbox bearer token is required." } });
    assert.equal(response.headers["Cache-Control"], "no-store");
  }
  assert.equal(get("/v1/properties/DEMO-01", "Bearer wrong_token_with_enough_characters").status, 401);
  assert.equal(handleSandboxRequest({ method: "GET", path: "/v1/properties/DEMO-01" }, undefined).status, 503);
});

test("search returns synthetic address matches, respects limits and handles empty results", () => {
  const response = get("/v1/properties/search?q=12+SAMPLE+Orchard+Lane%2C+Orange");
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    data: { total: 1, results: [{ id: "DEMO-01", address: "12 Sample Orchard Lane", suburb: "Orange", state: "NSW" }] },
    meta: { dataset: "acquire-demo-v1", dataOrigin: "synthetic", currency: "AUD" },
  });
  assert.deepEqual(get("/v1/properties/search?q=Orange&limit=1").body, {
    data: { total: 2, results: [{ id: "DEMO-01", address: "12 Sample Orchard Lane", suburb: "Orange", state: "NSW" }] },
    meta: { dataset: "acquire-demo-v1", dataOrigin: "synthetic", currency: "AUD" },
  });
  assert.equal(get("/v1/properties/search?q=Unknown").status, 200);
  assert.equal(get("/v1/properties/search").status, 400);
  assert.equal(get("/v1/properties/search?q=Orange&limit=0").status, 400);
});

test("property details expose pricing assumptions and exclude workspace records", () => {
  const response = get("/v1/properties/demo-02");
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    data: {
      id: "DEMO-02", address: "8 Sample Station Walk", suburb: "Bathurst", state: "NSW",
      propertyType: "Townhouse", bedrooms: 2, bathrooms: 2, landAreaSquareMetres: 245, snapshotDate: "2026-12-01",
      marketBenchmark: marketBenchmarkFor("Bathurst", "NSW"),
      pricingAssumptions: { purchasePrice: 495000, resalePrice: 580000, weeklyRent: 650, source: "synthetic_fixture" },
    },
    meta: { dataset: "acquire-demo-v1", dataOrigin: "synthetic", currency: "AUD" },
  });
  assert.equal(get("/v1/properties/AU-01").status, 404);
});

test("published benchmarks retain their postcode, series, sample and source", () => {
  const response = get("/v1/market/benchmarks");
  assert.equal(response.status, 200);
  const { data, meta } = response.body as {
    data: { results: NonNullable<ReturnType<typeof marketBenchmarkFor>>[] };
    meta: { dataOrigin: string };
  };
  assert.equal(meta.dataOrigin, "government_aggregate");
  assert.deepEqual(data.results.map(({ locality, postcode, sale, rent }) => [
    locality, postcode, sale.median, sale.salesCount, rent.medianWeekly, rent.newBondsCount,
  ]), [
    ["Orange", "2800", 765000, 185, 570, 178],
    ["Bathurst", "2795", 750000, 169, 560, 119],
    ["Dubbo", "2830", 675000, 222, 550, 158],
  ]);
  assert.equal(data.results[0].source.license, "CC BY 4.0");
  assert.equal(data.results[0].sale.referencePeriod, "2026-Q1");
  assert.equal(data.results[0].rent.referencePeriod, "2026-Q2");
  assert.deepEqual(get("/v1/market/benchmarks?postcode=2830").body, { data: { results: [data.results[2]] }, meta });
  assert.equal(get("/v1/market/benchmarks?postcode=28").status, 400);
  assert.equal(get("/v1/market/benchmarks?postcode=2800&postcode=2830").status, 400);
  assert.equal(get("/v1/market/benchmarks?postcode=2000").status, 404);
  assert.equal(handleSandboxRequest({ method: "POST", path: "/v1/market/benchmarks", authorization }, token).status, 405);
  assert.equal(marketBenchmarkFor(" orange ", "nsw")?.postcode, "2800");
  assert.equal(marketBenchmarkFor("Bathurst", "VIC"), undefined);
});

test("feasibility reuses demo prices, tracks overrides, and computes resale and rental scenarios", () => {
  const base = post(sample);
  const downside = post({ ...sample, assumptions: { sale: 562500 } });
  const hold = post({ propertyId: "DEMO-02", strategy: "rental" });
  for (const response of [base, downside, hold]) assert.equal(response.status, 200);
  const model = (response: typeof base) => (response.body as {
    data: {
      inputs: Record<string, unknown>;
      assumptionSources: Record<string, string>;
      result: Record<string, number>;
      marketBenchmark: ReturnType<typeof marketBenchmarkFor>;
    };
  }).data;
  assert.equal(model(base).result.profit, 71780);
  assert.equal(model(base).marketBenchmark?.sale.median, 765000);
  assert.equal(model(base).assumptionSources.sale, "sandbox_default");
  assert.equal(model(downside).result.profit, 10655);
  assert.equal(model(downside).assumptionSources.sale, "caller");
  assert.equal(model(hold).inputs.weeklyRent, 650);
  assert.equal(model(hold).marketBenchmark?.rent.medianWeekly, 560);
  assert.ok(model(hold).result.annualCash < 0);
  assert.equal(post({ propertyId: "DEMO-03", strategy: "rental" }).status, 422);
  assert.equal(post({ propertyId: "DEMO-03", strategy: "rental", assumptions: { weeklyRent: 600, acquisitionCosts: 14000 } }).status, 200);
});

test("feasibility rejects malformed requests, unknown fields and invalid assumptions", () => {
  assert.equal(post(sample, { contentType: "text/plain" }).status, 415);
  assert.equal(post(sample, { body: Buffer.from("{") }).status, 400);
  assert.equal(post(sample, { body: Buffer.alloc(16 * 1024 + 1) }).status, 413);
  assert.equal(post({ ...sample, assumptions: { price: -1 } }).status, 422);
  assert.equal(post({ ...sample, assumptions: { sellingRate: 100 } }).status, 422);
  assert.equal(post({ ...sample, assumptions: { extra: 1 } }).status, 422);
  assert.equal(post({ ...sample, assumptions: null }).status, 422);
  assert.equal(post({ ...sample, propertyId: "missing" }).status, 404);
  assert.equal(get("/v1/feasibility").status, 405);
  assert.equal(get("/v1/unknown").status, 404);
});
