import assert from "node:assert/strict";
import { AcquireClient } from "./acquire-client.mjs";

const { ACQUIRE_SANDBOX_URL:baseUrl, ACQUIRE_SANDBOX_TOKEN:token, ACQUIRE_GOOGLE_ID_TOKEN:identity } = process.env;
assert.ok(baseUrl && token && identity,"Configure the existing sandbox credentials in the environment.");
const client = new AcquireClient({baseUrl,token,identityToken:async()=>identity});

const leura = await client.search("30 Leura Rd, Orange NSW 2800");
assert.ok(leura.results.some(row=>row.id==="AU-01"), "Resolve the original 30 Leura Road address");
const external = await client.search("346 Panorama Avenue Bathurst 2795");
assert.ok(external.results.some(record=>record.id.startsWith("NSW-")), "Resolve a real address outside the research catalogue");
const externalDetails = await client.property(external.results[0].id);
assert.equal(externalDetails.address.id, external.results[0].id);
assert.equal(externalDetails.facts,null);

const [property,planning,opportunities] = await Promise.all([client.property("AU-01"),client.planning("AU-01"),
  client.opportunities({suburb:"Orange",budget:650000})]);
assert.equal(property.address.address,"30 Leura Road");
assert.ok(property.value?.count>=3 && property.value.low<property.value.high);
assert.ok(property.sales.every(sale=>sale.url.startsWith("https://")));
assert.ok(planning.layers.some(layer=>layer.name==="Land zoning"&&layer.labels.some(label=>label.includes("R2"))));
assert.ok(opportunities.results.some(record=>record.id==="AU-01"));
assert.equal((await client.development({acquisition:400000,construction:500000,professionalFees:30000,contingencyRate:10,
  financeAndHolding:20000,sellingRate:2,units:2,salePerUnit:620000})).profit,215200);
const stress = await client.stress({purchase:499000,resale:600000,renovation:30000,fixedCosts:12000,sellingRate:2,
  loan:400000,interestRate:6,months:6,monthlyHolding:500,saleDrop:10,renovationOverrun:20,extraMonths:3,rateRise:2});
assert.equal(stress.downside.profit,-46300);
const assessment = await client.assess("AU-01");
assert.ok(assessment.comparableSales>=3);
assert.equal(assessment.localPriceIndication.midpoint,property.value.midpoint);
const unauthorised = new AcquireClient({baseUrl,token:"A".repeat(40),identityToken:async()=>identity});
await assert.rejects(()=>unauthorised.property("AU-01"),{status:401});
console.log(JSON.stringify({subject:property.address.address,external:externalDetails.address.address,
  sales:property.sales.length,range:property.value,zoning:planning.layers[0].labels,model:assessment.model,
  stressDownside:stress.downside.profit,authRejection:401}));
