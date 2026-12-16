import assert from "node:assert/strict";
import { test } from "node:test";
import { handleSandboxRequest, type SandboxRequest } from "../functions/src/sandbox.ts";
import { marketBenchmarkFor } from "../app/lib/market-benchmarks.ts";

import { bundledBenchmarks } from "../app/lib/market-benchmarks.seed.ts";
import { nextBenchmarkPublication } from "../functions/src/benchmark-publication.ts";
import type { AssessmentResult } from "../app/lib/property-assessment.ts";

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

test("the sandbox fails closed and applies bearer authentication to all routes", async () => {
  for (const path of ["/v1/properties/search?q=Orange", "/v1/properties/DEMO-01", "/v1/feasibility", "/v1/market/benchmarks"]) {
    const response = await get(path, "");
    assert.equal(response.status, 401);
    assert.deepEqual(response.body, { error: { code: "unauthorized", message: "A valid sandbox bearer token is required." } });
    assert.equal(response.headers["Cache-Control"], "no-store");
  }
  assert.equal((await get("/v1/properties/DEMO-01", "Bearer wrong_token_with_enough_characters")).status, 401);
  assert.equal((await handleSandboxRequest({ method: "GET", path: "/v1/properties/DEMO-01" }, undefined)).status, 503);
});

test("search returns synthetic address matches, respects limits and handles empty results", async () => {
  const response = await get("/v1/properties/search?q=12+SAMPLE+Orchard+Lane%2C+Orange&catalog=demo");
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    data: { total: 1, results: [{ id: "DEMO-01", address: "12 Sample Orchard Lane", suburb: "Orange", state: "NSW", postcode: "2800" }] },
    meta: { dataset: "acquire-demo-v1", dataOrigin: "synthetic", currency: "AUD" },
  });
  assert.deepEqual((await get("/v1/properties/search?q=Orange&limit=1&catalog=demo")).body, {
    data: { total: 2, results: [{ id: "DEMO-01", address: "12 Sample Orchard Lane", suburb: "Orange", state: "NSW", postcode: "2800" }] },
    meta: { dataset: "acquire-demo-v1", dataOrigin: "synthetic", currency: "AUD" },
  });
  assert.equal((await get("/v1/properties/search?q=Unknown")).status, 200);
  assert.equal((await get("/v1/properties/search")).status, 400);
  assert.equal((await get("/v1/properties/search?q=Orange&limit=0")).status, 400);
});

test("property details expose pricing assumptions and exclude workspace records", async () => {
  const response = await get("/v1/properties/demo-02");
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    data: {
      id: "DEMO-02", address: "8 Sample Station Walk", suburb: "Bathurst", state: "NSW", postcode: "2795",
      propertyType: "Townhouse", bedrooms: 2, bathrooms: 2, landAreaSquareMetres: 245, snapshotDate: "2026-12-01",
      marketBenchmark: marketBenchmarkFor(bundledBenchmarks, "Bathurst", "NSW"),
      matchedRentBenchmark: null, marketBenchmarkCheckedAt: null, marketBenchmarkRefreshedAt: null,
      pricingAssumptions: { purchasePrice: 495000, resalePrice: 580000, weeklyRent: 650, source: "synthetic_fixture" },
    },
    meta: { dataset: "acquire-demo-v1", dataOrigin: "synthetic", currency: "AUD" },
  });
  assert.equal((await get("/v1/properties/AU-99")).status, 404);
});

test("real address search returns a stable ID and details expose the recorded sources", async () => {
  const search = await get("/v1/properties/search?q=30+Leura+Rd%2C+Orange+NSW+2800");
  assert.equal(search.status, 200);
  assert.deepEqual(search.body, {
    data: { total: 1, results: [{ id: "AU-01", address: "30 Leura Road", suburb: "Orange", state: "NSW", postcode: "2800" }] },
    meta: { dataset: "acquire-research-v1", dataOrigin: "manual_listing_snapshot", currency: "AUD" },
  });
  for (const query of ["3+Leura+Road", "30+Leura+Road+2795", "12+Sample+Orchard+Lane"]) {
    assert.deepEqual((await get(`/v1/properties/search?q=${query}`)).body, {
      data: { total: 0, results: [] },
      meta: { dataset: "acquire-research-v1", dataOrigin: "manual_listing_snapshot", currency: "AUD" },
    });
  }
  assert.equal((await get("/v1/properties/search?q=Orange&catalog=unknown")).status, 400);
  const details = await get("/v1/properties/AU-01");
  assert.equal(details.status, 200);
  const { data } = details.body as { data: {
    bedrooms: number; bathrooms: number; landAreaSquareMetres: number;
    owner?: string; notes?: string;
    priceEvidence: {
      listing: { amount: number; sourceUrl: string };
      resale: { amount: number; kind: string };
    };
    matchedRentBenchmark: { medianWeekly: number };
  } };
  assert.deepEqual([data.bedrooms, data.bathrooms, data.landAreaSquareMetres], [3, 1, 613]);
  assert.equal(data.priceEvidence.listing.amount, 499000);
  assert.match(data.priceEvidence.listing.sourceUrl, /domain\.com\.au\/30-leura-road-orange/);
  assert.equal(data.priceEvidence.resale.amount, 725000);
  assert.equal(data.priceEvidence.resale.kind, "scenario_assumption");
  assert.equal(data.matchedRentBenchmark.medianWeekly, 580);
  assert.equal(data.owner, undefined);
  assert.equal(data.notes, undefined);
});

test("Gemini assessments require private authentication and a researched property", async () => {
  const path = "/v1/properties/AU-01/assessment";
  const expected = {
    propertyId: "AU-01", model: "gemini-3.5-flash", assessedAt: "2026-10-24T00:00:00.000Z",
    evidenceConfidence: "Insufficient evidence", comparableSales: 0,
    summary: "The evidence is limited.", pricing: "Review comparable sales.",
    dueDiligence: ["Inspect the property.", "Verify recent sales."], sourceIds: ["guide"], sources: [],
  };
  let result: AssessmentResult = { status: "ready", assessment: expected };
  let calls = 0;
  const assess = async (property: { id: string }) => {
    assert.equal(property.id, expected.propertyId);
    calls += 1;
    return result;
  };
  const request = (overrides?: Partial<SandboxRequest>) => handleSandboxRequest(
    { path, method: "POST", authorization, ...overrides }, token, undefined, assess,
  );
  assert.equal((await request({ authorization: "" })).status, 401);
  assert.equal((await request({ method: "GET" })).status, 405);
  assert.equal((await request({ path: "/v1/properties/DEMO-01/assessment" })).status, 404);
  assert.equal(calls, 0);
  assert.deepEqual((await request()).body, {
    data: expected,
    meta: { dataset: "acquire-research-v1", dataOrigin: "manual_listing_snapshot", currency: "AUD" },
  });
  result = { status: "pending" };
  assert.equal(new Headers((await request()).headers).get("Retry-After"), "5");
  result = { status: "unavailable" };
  assert.equal((await request()).status, 503);
});

test("real feasibility shares the website's calculation and attributes supplied assumptions", async () => {
  const scenario = { propertyId: "AU-01", strategy: "resale" };
  const base = await post(scenario);
  const downside = await post({ ...scenario, assumptions: { sale: 652500 } });
  const rent = { propertyId: "AU-01", strategy: "rental" };
  const rental = await post({ ...rent, assumptions: { weeklyRent: 580, acquisitionCosts: 19642 } });
  for (const response of [base, downside, rental]) assert.equal(response.status, 200);
  const model = (response: typeof base) => (response.body as { data: {
    inputs: Record<string, number>;
    result: Record<string, number>;
    assumptionSources: Record<string, string>;
  } }).data;
  assert.equal(model(base).result.total, 586727);
  assert.equal(model(base).result.profit, 138273);
  assert.equal(model(base).result.stress10, 65773);
  assert.equal(model(base).assumptionSources.sale, "research_snapshot");
  assert.equal(model(base).assumptionSources.targetRoi, "model_default");
  assert.equal(model(downside).result.profit, 65773);
  assert.equal(model(downside).assumptionSources.sale, "caller");
  assert.equal((await post(rent)).status, 422);
  assert.equal(model(rental).inputs.weeklyRent, 580);
  assert.equal(model(rental).assumptionSources.weeklyRent, "caller");
});

test("published benchmarks retain their postcode, series, sample and source", async () => {
  const response = await get("/v1/market/benchmarks");
  assert.equal(response.status, 200);
  const { data, meta } = response.body as {
    data: { results: NonNullable<ReturnType<typeof marketBenchmarkFor>>[] };
    meta: { dataOrigin: string };
  };
  assert.equal(meta.dataOrigin, "government_aggregate");
  assert.deepEqual(data.results.map(({ locality, postcode, sale, rent }) => [
    locality, postcode, sale.median, sale.salesCount, rent.medianWeekly, rent.newBondsCount,
  ]), [
    ["Orange", "2800", 775000, 213, 580, 173],
    ["Bathurst", "2795", 785000, 189, 565, 117],
    ["Dubbo", "2830", 719000, 208, 550, 183],
  ]);
  assert.equal(data.results[0].source.license, "CC BY 4.0");
  assert.equal(data.results[0].sale.referencePeriod, "2026-Q2");
  assert.equal(data.results[0].rent.referencePeriod, "2026-Q3");
  assert.deepEqual((await get("/v1/market/benchmarks?postcode=2830")).body, { data: { results: [data.results[2]] }, meta });
  assert.equal((await get("/v1/market/benchmarks?postcode=28")).status, 400);
  assert.equal((await get("/v1/market/benchmarks?postcode=2800&postcode=2830")).status, 400);
  assert.equal((await get("/v1/market/benchmarks?postcode=2000")).status, 404);
  assert.equal((await handleSandboxRequest({ method: "POST", path: "/v1/market/benchmarks", authorization }, token)).status, 405);
  assert.equal(marketBenchmarkFor(bundledBenchmarks, " orange ", "nsw")?.postcode, "2800");
  assert.equal(marketBenchmarkFor(bundledBenchmarks, "Bathurst", "VIC"), undefined);
});

test("each authorized benchmark request reads the current snapshot and denied requests do not read it", async () => {
  const path = "/v1/market/benchmarks?postcode=2800";
  const checked = ["2026-10-23T00:00:00.000Z", "2026-10-23T03:00:00.000Z"];
  let reads = 0;
  const readBenchmarks = async () => ({ ...bundledBenchmarks, checkedAt: checked[reads++] });
  const denied = await handleSandboxRequest({ method: "GET", path }, token, readBenchmarks);
  assert.equal(denied.status, 401);
  for (const checkedAt of checked) {
    const response = await handleSandboxRequest({ method: "GET", path, authorization }, token, readBenchmarks);
    assert.equal(response.status, 200);
    assert.equal((response.body as { meta: { checkedAt: string } }).meta.checkedAt, checkedAt);
  }
  assert.equal(reads, 2);
});

test("an unchanged NSW release advances only the last-checked date", () => {
  const firstCheck = "2026-10-23T00:00:00.000Z";
  const nextCheck = "2026-10-23T03:00:00.000Z";
  const finalCheck = "2026-10-23T06:00:00.000Z";
  const previous = { ...bundledBenchmarks, checkedAt: firstCheck };
  const same = nextBenchmarkPublication(previous, { ...bundledBenchmarks, checkedAt: nextCheck });
  assert.equal(same?.updated, false);
  assert.equal(same?.snapshot.checkedAt, nextCheck);
  assert.equal(same?.snapshot.refreshedAt, firstCheck);
  const changed = structuredClone(bundledBenchmarks.results);
  changed[0].sale.median += 1000;
  const publication = nextBenchmarkPublication(same?.snapshot, { results: changed, checkedAt: finalCheck });
  assert.equal(publication?.updated, true);
  assert.equal(publication?.snapshot.refreshedAt, finalCheck);
  assert.equal(nextBenchmarkPublication(publication?.snapshot, { ...bundledBenchmarks, checkedAt: nextCheck }), null);
});

test("feasibility reuses demo prices, tracks overrides, and computes resale and rental scenarios", async () => {
  const base = await post(sample);
  const downside = await post({ ...sample, assumptions: { sale: 562500 } });
  const hold = await post({ propertyId: "DEMO-02", strategy: "rental" });
  for (const response of [base, downside, hold]) assert.equal(response.status, 200);
  const model = (response: typeof base) => (response.body as {
    data: {
      inputs: Record<string, unknown>;
      assumptionSources: Record<string, string>;
      result: Record<string, number>;
      marketBenchmark: ReturnType<typeof marketBenchmarkFor>;
      matchedRentBenchmark: { medianWeekly: number } | null;
    };
  }).data;
  assert.equal(model(base).result.profit, 71780);
  assert.equal(model(base).marketBenchmark?.sale.median, 775000);
  assert.equal(model(base).assumptionSources.sale, "sandbox_default");
  assert.equal(model(downside).result.profit, 10655);
  assert.equal(model(downside).assumptionSources.sale, "caller");
  assert.equal(model(hold).inputs.weeklyRent, 650);
  assert.equal(model(hold).marketBenchmark?.rent.medianWeekly, 565);
  assert.equal(model(base).matchedRentBenchmark?.medianWeekly, 580);
  assert.equal(model(hold).matchedRentBenchmark, null);
  assert.ok(model(hold).result.annualCash < 0);
  assert.equal((await post({ propertyId: "DEMO-03", strategy: "rental" })).status, 422);
  assert.equal((await post({ propertyId: "DEMO-03", strategy: "rental", assumptions: { weeklyRent: 600, acquisitionCosts: 14000 } })).status, 200);
});

test("feasibility rejects malformed requests, unknown fields and invalid assumptions", async () => {
  assert.equal((await post(sample, { contentType: "text/plain" })).status, 415);
  assert.equal((await post(sample, { body: Buffer.from("{") })).status, 400);
  assert.equal((await post(sample, { body: Buffer.alloc(16 * 1024 + 1) })).status, 413);
  assert.equal((await post({ ...sample, assumptions: { price: -1 } })).status, 422);
  assert.equal((await post({ ...sample, assumptions: { sellingRate: 100 } })).status, 422);
  assert.equal((await post({ ...sample, assumptions: { extra: 1 } })).status, 422);
  assert.equal((await post({ ...sample, assumptions: null })).status, 422);
  assert.equal((await post({ ...sample, propertyId: "missing" })).status, 404);
  assert.equal((await get("/v1/feasibility")).status, 405);
  assert.equal((await get("/v1/unknown")).status, 404);
});
