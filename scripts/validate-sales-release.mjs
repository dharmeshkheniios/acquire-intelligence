import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { parseSnapshot } from "../app/lib/interest.ts";

const path = process.argv[2];
assert.ok(path, "Supply a JSON sales release path.");
const input = JSON.parse(await readFile(path,"utf8"));
assert.match(input.asOf ?? "", /^\d{4}-\d{2}-\d{2}$/);
const date = new Date(input.asOf + "T00:00:00Z");
assert.equal(date.toISOString().slice(0,10), input.asOf);
assert.ok(typeof input.provider === "string" && input.provider.trim() && input.provider.length <= 120);
assert.ok(typeof input.rightsReference === "string" && input.rightsReference.trim() && input.rightsReference.length <= 240);
const saleJson = JSON.stringify(input.sales);
assert.ok(Buffer.byteLength(saleJson) <= 650_000, "This release exceeds the Firestore snapshot limit.");
const sales = parseSnapshot(saleJson,"NSW");
for (const sale of sales) {
  assert.match(sale.month,/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) 20\d{2}$/);
  assert.ok(Date.parse("1 "+sale.month+" UTC") <= date.valueOf(), "Sale month exceeds release date.");
}
console.log(JSON.stringify({ asOf: input.asOf, provider: input.provider, rightsReference: input.rightsReference, sales: saleJson }));
