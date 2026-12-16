import assert from "node:assert/strict";
import { test } from "node:test";
import { calc, initialProperties } from "../app/data.ts";
import { demoStorageKey, demoWorkspace } from "../app/lib/demo-workspace.ts";
import { evidenceSummary, rental, resale, riskSummary } from "../app/lib/finance.ts";

test("demo records link to fictional properties and use separate browser keys", () => {
  const propertyIds = new Set(demoWorkspace["acquire-au-properties-v1"].map(({ id }) => id));
  assert.equal(propertyIds.size, 4);
  assert.ok(initialProperties.every(({ id }) => !propertyIds.has(id)));

  const linkedIds = [
    ...demoWorkspace["acquire-au-watch-v1"],
    ...demoWorkspace["acquire-au-contacts-v1"].map(({ propertyId }) => propertyId),
    ...demoWorkspace["acquire-au-docs-v1"].map(({ propertyId }) => propertyId),
    ...demoWorkspace.comparison,
    ...Object.keys(demoWorkspace.evidence),
    ...Object.keys(demoWorkspace["resale-models"]),
    ...Object.keys(demoWorkspace["rental-models"]),
    ...Object.keys(demoWorkspace.risks),
    ...Object.keys(demoWorkspace.strategies),
  ];
  assert.ok(linkedIds.every(id => propertyIds.has(id)));
  assert.equal(demoStorageKey("test-user", "comparison"), "acquire-demo-test-user-comparison");
  assert.notEqual(demoStorageKey("test-user", "comparison"), demoStorageKey("another-user", "comparison"));
});

test("demo fixtures cover resale, rental, evidence, risk and completed deals", () => {
  const properties = demoWorkspace["acquire-au-properties-v1"];
  assert.equal(resale(demoWorkspace["resale-models"]["DEMO-01"]).profit, 71780);
  assert.ok(rental(demoWorkspace["rental-models"]["DEMO-02"]).annualCash < 0);
  assert.ok(calc(properties.find(({ id }) => id === "DEMO-03")!).profit < 0);
  assert.equal(properties.find(({ stage }) => stage === "Closed")?.actualProfit, 42000);
  assert.equal(evidenceSummary(demoWorkspace.evidence["DEMO-01"]).median, 620000);
  assert.equal(riskSummary(demoWorkspace.risks["DEMO-03"]).high, 1);
});
