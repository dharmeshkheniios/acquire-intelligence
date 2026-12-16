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
assert.deepEqual(benchmarks.data.results.map(({ postcode, sale, rent }) => [postcode, sale.median, rent.medianWeekly]),
  [["2800", 765000, 570], ["2795", 750000, 560], ["2830", 675000, 550]]);
const dubbo = await request("/market/benchmarks?postcode=2830", 200, { headers });
assert.deepEqual(dubbo.data.results, [benchmarks.data.results[2]]);
assert.equal((await request("/market/benchmarks?postcode=2000", 404, { headers })).error.code, "benchmark_not_found");
const search = await request("/properties/search?q=12%20Sample%20Orchard%20Lane", 200, { headers });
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
assert.equal(rental.data.marketBenchmark.rent.medianWeekly, 560);
assert.ok(rental.data.result.annualCash < 0);

assert.equal((await scenario({ propertyId: "DEMO-02", strategy: "rental", assumptions: { weeklyRent: -1 } }, 422)).error.code, "invalid_assumptions");
console.log("Sandbox HTTP smoke test passed for benchmarks, bearer authentication, address search, details, resale, rental and input validation.");
