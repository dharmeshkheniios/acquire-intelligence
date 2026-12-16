import {strict as assert} from "node:assert";
import {test} from "node:test";
import {development,stressFeasibility,matchSavedAddress} from "../app/lib/research.ts";
import {handleSandboxRequest} from "../functions/src/sandbox.ts";
import {initialProperties} from "../app/data.ts";
import {parseContactCsv} from "../app/lib/contact-import.ts";
import {removeSourceIdentifiers} from "../app/lib/property-assessment.ts";

test("research routes preserve private authentication, derive action from URL and validate methods",async()=>{
  const token = "a".repeat(40);
  const get = {method:"GET",path:"/v2/addresses/search?q=30+Leura+Road+Orange"};
  const execute = async (input:Record<string,unknown>) => ({input});
  assert.equal((await handleSandboxRequest(get,token,undefined,undefined,execute)).status,401);
  const authorization = "Bearer "+token;
  const response = await handleSandboxRequest({...get,authorization},token,undefined,undefined,execute);
  assert.equal(response.status,200);
  assert.match(JSON.stringify(response.body), /30 Leura Road Orange/);
  assert.equal((await handleSandboxRequest({...get,authorization,method:"POST"},token,undefined,undefined,execute)).status,405);
  const body = new TextEncoder().encode(JSON.stringify({action:"property",inputs:{}}));
  const post = await handleSandboxRequest({path:"/v2/feasibility/stress",method:"POST",authorization,contentType:"application/json",body},
    token,undefined,undefined,execute);
  assert.match(JSON.stringify(post.body), /"action":"stress"/);
});

test("combined downside changes sale, finance, carrying and repairs while preserving the break-even formula",()=>{
  const result=stressFeasibility({purchase:499000,resale:600000,renovation:30000,fixedCosts:12000,sellingRate:2,
    loan:400000,interestRate:6,months:6,monthlyHolding:500,saleDrop:10,renovationOverrun:20,extraMonths:3,rateRise:2});
  assert.equal(result.base.cost,568000);
  assert.equal(result.base.profit,32000);
  assert.equal(result.downside.cost,586300);
  assert.equal(result.downside.profit,-46300);
  assert.ok(result.downside.breakEven > result.base.breakEven);
});

test("development includes contingency, selling costs and per-unit break-even",()=>{
  const output=development({acquisition:400000,construction:500000,professionalFees:30000,contingencyRate:10,
    financeAndHolding:20000,sellingRate:2,units:2,salePerUnit:620000});
  assert.equal(output.totalCost,1024800);
  assert.equal(output.profit,215200);
  assert.equal(Math.round(output.breakEvenPerUnit),510204);
});

test("an official search result reopens a saved address",()=>{
  assert.equal(matchSavedAddress(initialProperties[0],{id:"NSW-123",address:"30 Leura Road",suburb:"Orange",
    state:"NSW",postcode:"2800",location:{lng:149,lat:-33},sourceUrl:"https://data.nsw.gov.au/"}),true);
});

test("contact import handles quoted commas and skips existing emails and invalid property IDs",()=>{
  const rows = 'name,email,propertyId\r\n"Agent, First",first@example.org,AU-01\r\nSecond,FIRST@EXAMPLE.ORG,AU-01\r\nThird,third@example.org,invalid';
  const imported = parseContactCsv(rows,initialProperties,[]);
  assert.equal(imported.entries[0].name,"Agent, First");
  assert.equal(imported.entries[0].propertyId,"AU-01");
  assert.equal(imported.issues.length,2);
});

test("Gemini prose hides internal IDs while keeping source links in the structured result",()=>{
  const ids=new Set(["sale-1","sale-2","sale-3","resale"]);
  assert.equal(removeSourceIdentifiers("The properties located nearby at sale-1, sale-2, and sale-3 support the range (resale).",ids),
    "The properties located nearby support the range.");
  assert.equal(removeSourceIdentifiers("The price in sale-1 needs checking.",ids),"The price in the linked record needs checking.");
});
