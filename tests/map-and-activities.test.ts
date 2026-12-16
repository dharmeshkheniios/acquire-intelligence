import assert from "node:assert/strict";
import { test } from "node:test";
import { initialProperties } from "../app/data.ts";
import { demoWorkspace } from "../app/lib/demo-workspace.ts";
import { evidenceSummary } from "../app/lib/finance.ts";
import { locate, distance, projected, sheets, parseSnapshot, priceBand, saleEvidence } from "../app/lib/interest.ts";
import { agenda, type Activity } from "../app/lib/activities.ts";

test("all researched addresses have NSW points on the appropriate map and demo properties do not",()=>{
  for(const p of initialProperties){
    const point=locate(p);
    assert.ok(point);
    const {x,y}=projected(point);
    const map=p.city==="Orange"?sheets.orange:sheets.bathurst;
    assert.ok(Math.abs(x-map.x)<map.w/2 && Math.abs(y-map.y)<map.h/2);
  }
  assert.equal(locate(initialProperties[6])?.city,"South Bathurst");
  assert.equal(locate({...initialProperties[0],state:"WA"}),null);
  assert.equal(locate({...initialProperties[0],address:"32 Leura Road"}),null);
  assert.ok(demoWorkspace["acquire-au-properties-v1"].every(p=>!locate(p)));
});
test("map aligns with NSW export and thresholds have explicit inclusive lower bounds",()=>{
  const subject=locate(initialProperties[0])!;
  const {x,y}=projected(subject);
  assert.ok(Math.abs(x-16599224.4785)<0.02&&Math.abs(y+3935456.7735)<0.02);
  assert.ok(Math.abs(distance(subject,{lng:149.11531346,lat:-33.30191146})-181)<=1);
  assert.deepEqual([449999,450000,499999,500000].map(n=>priceBand(n,[450000,500000])),[0,1,1,2]);
});
test("reject invalid or duplicate observations and require explicit selection for median",()=>{
  const sale={id:"1",address:"Example",city:"Orange",price:123456,month:"Jun 2026",beds:3,baths:1,land:null,
    url:"https://example.com.au/test",lng:149.1,lat:-33.3};
  assert.throws(()=>parseSnapshot(JSON.stringify([sale,sale])));
  for(const patch of [{url:"javascript:1"},{price:0},{lat:null},{price:"200"}]){
    assert.throws(()=>parseSnapshot(JSON.stringify([{...sale,...patch}])));
  }
  const evidence=saleEvidence(parseSnapshot(JSON.stringify([sale]))[0],"2026-12-16");
  assert.equal(evidenceSummary([evidence]).median,null);
  assert.equal(evidenceSummary([{...evidence,similar:true}]).median,sale.price);
});
test("open tasks and draft or sent offers count as pending, completed work stays out of due list",()=>{
  const base:Activity={id:"t",propertyId:"abc",title:"Review",type:"Follow-up",date:"2026-12-01",amount:0,contactId:"",status:"Open"};
  const items:Activity[]=[base,{...base,type:"Offer",status:"Sent",date:"2026-12-02"},{...base,status:"Done"},
    {...base,type:"Offer",status:"Draft",date:"2026-11-30"},{...base,type:"Offer",status:"Accepted"}];
  assert.deepEqual(agenda(items,"Due now","2026-12-01").map(a=>a.status),["Draft","Open"]);
  assert.equal(agenda(items,"Completed","2026-12-01").length,2);
  assert.equal(agenda(items,"Offers","2026-12-01").length,3);
});
