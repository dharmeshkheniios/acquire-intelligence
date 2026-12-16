import assert from "node:assert/strict";

const base = process.env.ACQUIRE_SANDBOX_URL ??
  "http://127.0.0.1:5001/demo-acquire-intelligence/australia-southeast1/sandbox";
const token = process.env.ACQUIRE_SANDBOX_TOKEN;
if (!token) throw new Error("Set ACQUIRE_SANDBOX_TOKEN before running the sandbox smoke test.");

const identityToken = process.env.ACQUIRE_GOOGLE_ID_TOKEN;
const invocationHeaders = identityToken ? { "X-Serverless-Authorization": `Bearer ${identityToken}` } : {};
const headers = { ...invocationHeaders, Authorization: `Bearer ${token}` };

async function request(path, expectedStatus, options = {}) {
  const response = await fetch(`${base}/v1${path}`, {
    ...options,
    signal: AbortSignal.timeout(15_000),
  });
  assert.equal(response.status, expectedStatus, path);
  return response.json();
}

async function scenario(body, expectedStatus = 200) {
  return request("/feasibility", expectedStatus, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

assert.equal((await request("/properties/DEMO-01", 401, { headers: invocationHeaders })).error.code, "unauthorized");
assert.equal((await request("/market/benchmarks", 401, { headers: invocationHeaders })).error.code, "unauthorized");
const benchmarks = await request("/market/benchmarks", 200, { headers });
assert.equal(benchmarks.meta.dataOrigin, "government_aggregate");
assert.deepEqual(benchmarks.data.results.map(({ postcode }) => postcode), ["2800", "2795", "2830"]);
for (const { sale, rent, salesByTitle, rentsByDwelling } of benchmarks.data.results) {
  assert.ok(/^20\d{2}-Q[1-4]$/.test(sale.referencePeriod));
  assert.ok(/^20\d{2}-Q[1-4]$/.test(rent.referencePeriod));
  assert.ok(salesByTitle.some(series => series.dwellingType === "All dwellings"));
  assert.ok(rentsByDwelling.some(series => series.dwellingType === "House" && series.bedrooms === 3));
}
const dubbo = await request("/market/benchmarks?postcode=2830", 200, { headers });
assert.deepEqual(dubbo.data.results, [benchmarks.data.results[2]]);
assert.equal((await request("/market/benchmarks?postcode=2000", 404, { headers })).error.code, "benchmark_not_found");
const search = await request("/properties/search?q=12%20Sample%20Orchard%20Lane&catalog=demo", 200, { headers });
assert.equal(search.data.results[0].id, "DEMO-01");
assert.equal(search.meta.dataOrigin, "synthetic");

const details = await request("/properties/DEMO-01", 200, { headers });
assert.equal(details.data.pricingAssumptions.resalePrice, 625000);
assert.deepEqual(details.data.marketBenchmark, benchmarks.data.results[0]);

const resale = await scenario({ propertyId: "DEMO-01", strategy: "resale", assumptions: { sale: 562500 } });
assert.equal(resale.data.result.profit, 10655);
assert.equal(resale.data.assumptionSources.sale, "caller");

const rental = await scenario({ propertyId: "DEMO-02", strategy: "rental" });
assert.equal(rental.data.inputs.weeklyRent, 650);
assert.equal(rental.data.marketBenchmark.postcode, "2795");
if (rental.data.matchedRentBenchmark) {
  assert.equal(rental.data.matchedRentBenchmark.dwellingType, "Townhouse");
  assert.equal(rental.data.matchedRentBenchmark.bedrooms, 2);
}
assert.ok(rental.data.result.annualCash < 0);

assert.equal((await scenario({ propertyId: "DEMO-02", strategy: "rental", assumptions: { weeklyRent: -1 } }, 422)).error.code, "invalid_assumptions");

const realSearch = await request("/properties/search?q=30+Leura+Rd%2C+Orange+NSW+2800", 200, { headers });
assert.equal(realSearch.meta.dataOrigin, "manual_listing_snapshot");
assert.equal(realSearch.data.total, 1);
const propertyId = realSearch.data.results[0].id;
assert.equal(propertyId, "AU-01");
const realProperty = await request(`/properties/${propertyId}`, 200, { headers });
assert.equal(realProperty.data.priceEvidence.listing.amount, 499000);
assert.equal(realProperty.data.priceEvidence.resale.kind, "scenario_assumption");
const realResale = await scenario({ propertyId, strategy: "resale" });
assert.equal(realResale.data.result.profit, 138273);
assert.equal(realResale.data.assumptionSources.sale, "research_snapshot");
const realDownside = await scenario({ propertyId, strategy: "resale", assumptions: { sale: 652500 } });
assert.equal(realDownside.data.result.profit, 65773);
assert.equal(realDownside.data.assumptionSources.sale, "caller");
const realRental = await scenario({
  propertyId, strategy: "rental", assumptions: {
    acquisitionCosts: 19642, weeklyRent: realProperty.data.matchedRentBenchmark.medianWeekly,
  },
});
assert.equal(realRental.data.assumptionSources.weeklyRent, "caller");

console.log("Sandbox HTTP smoke test passed for benchmarks, bearer authentication, address search, details, resale, rental and input validation.");
