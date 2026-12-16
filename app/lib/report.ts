import {money,Property} from "../data";
import type {PlanningResult,PropertyResearch} from "./research";
import {Evidence,ResaleInputs,RentalInputs,RiskRecord,resale,rental,riskSummary,evidenceSummary,riskCategories} from "./finance";
const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]!));
const rows=(a:[string,unknown][])=>a.map(([k,v])=>`<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("");
export function researchReportHtml(record:PropertyResearch, planning:PlanningResult|null) {
 const {address,facts,guide,value,sales,saleSnapshot}=record;
 const link=(href:string,label:string)=>href.startsWith("https://") ? `<a href="${esc(href)}">${esc(label)}</a>` : esc(label);
 const name=address.address+", "+address.suburb+" NSW "+(address.postcode??"");
 return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${esc(name)} | Acquire property research</title><style>body{font:16px/1.55 system-ui;margin:36px auto;max-width:820px;
 padding:0 20px;color:#12382e}h2{margin-top:28px}li{margin:8px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #dbe7df}</style>
 <main><h1>${esc(name)}</h1><p>${link(address.sourceUrl,"NSW address record source")}</p>
 <dl>${facts?`<dt>Listing facts</dt><dd>${facts.bedrooms} beds · ${facts.bathrooms} baths · ${facts.landArea} m²
 ${facts.sourceUrl?link(facts.sourceUrl,"Listing source"):""}</dd>`:""}
 ${guide?`<dt>Advertised guide</dt><dd>${money(guide.amount)} · ${esc(guide.checkedAt)}</dd>`:""}
 <dt>Indicative as-is range</dt><dd>${value?money(value.low)+" to "+money(value.high)+" · "+value.count+" close matches":"Insufficient evidence"}</dd></dl>
 <p>Comparable matching uses distance, bedrooms, bathrooms and land area. Verify condition and renovation scope separately.</p>
 <h2>Reported sales</h2><p>${esc(saleSnapshot??"Sales snapshot unavailable")}</p>
 <ul>${sales.map(sale=>`<li>${link(sale.url,sale.address)} · ${money(sale.price)} · ${esc(sale.month)} · ${sale.distanceMetres} m · ${esc(sale.match)}</li>`).join("")}</ul>
 <h2>Planning</h2>${planning?`<p>Checked ${esc(planning.checkedAt)}. The check uses the address point. Confirm the entire parcel with the council.</p>
 <ul>${planning.layers.map(layer=>`<li>${link(layer.sourceUrl,layer.name)} · ${esc(layer.status)} · ${esc(layer.labels.join(", "))}</li>`).join("")}</ul>`:
  "<p>Planning layers were not checked in this report.</p>"}</main></html>`;
}
export function reportHtml(p:Property,ev:Evidence[],risk:RiskRecord,r:ResaleInputs,h:RentalInputs,strategy:string){
 const v=resale(r),l=rental(h),e=evidenceSummary(ev),s=riskSummary(risk);
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(p.address)} — Acquire investment report</title><style>body{font:15px/1.6 system-ui;margin:40px auto;max-width:900px;color:#17372d;padding:0 24px}h1{font-size:34px}h2{border-bottom:2px solid #d9e7de;margin-top:32px}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:10px;border-bottom:1px solid #e5ede7}th{width:40%}.note{padding:14px;background:#f4f7f1}.source{word-break:break-all}</style></head><body><h1>Acquire investment report</h1><p>${esc(p.address)}, ${esc(p.city)}, ${esc(p.state)} · ${esc(strategy)} · Generated ${new Date().toISOString().slice(0,10)}</p><p class="note">Screening calculations only. Inputs are editable assumptions, not an appraisal or advice. Property condition, availability, planning, taxation and finance are not independently verified.</p><h2>Resale feasibility</h2><table>${rows([["Purchase",money(r.price)],["Sale scenario",money(r.sale)],["Renovation",money(r.repairs)],["Fixed costs",money(r.fixedCosts)],["Purchase-dependent cost rate",r.purchaseRate+"%"],["Selling cost rate",r.sellingRate+"%"],["Total",money(v.total)],["Net profit",money(v.profit)],["ROI",v.roi.toFixed(1)+"%"],["Target ROI",r.targetRoi+"%"],["Maximum modeled offer",money(v.maxOffer)],["Break-even",v.breakEven===null?"Unavailable":money(v.breakEven)],["10% sale decline",money(v.stress10)]])}</table><h2>Rental strategy</h2><table>${rows([["Weekly rent assumption",money(h.weeklyRent)],["Vacancy weeks",h.vacancyWeeks],["Annual expenses",money(h.annualExpenses)],["Interest rate",h.interestRate+"%"],["Deposit",h.depositRate+"%"],["Loan type",h.loanType],["Annual debt repayments",money(l.debt)],["Pre-tax annual cash flow",money(l.annualCash)],["Gross yield",l.grossYield.toFixed(1)+"%"],["Cash on cash",l.cashOnCash.toFixed(1)+"%"]])}</table><h2>Evidence and comparables</h2><p>${esc(e.confidence)} · ${e.number} user-selected comparable sales · Median ${e.median===null?"Not available":money(e.median)}</p>${ev.map(x=>`<p><strong>${esc(x.kind)} — ${esc(x.address)} — ${money(x.value)}</strong><br>${esc(x.date)} · ${esc(x.note)}<br><span class="source">${esc(x.url)}</span></p>`).join("")||"<p>No evidence attached.</p>"}<h2>Due diligence</h2><p>${s.unverified} unverified · ${s.high} high risk · ${s.review} review needed</p><table>${rows(riskCategories.map(k=>[k,(risk[k]?.status??"Unverified")+" | "+(risk[k]?.date??"")+" | "+(risk[k]?.source??"")+" | "+(risk[k]?.note??"")]))}</table><h2>Research notes</h2><p>${esc(p.notes)}</p></body></html>`;
}
export function downloadReport(p:Pick<Property,"address">,html:string){const blob=new Blob([html],{type:"text/html;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=p.address.replace(/[^a-zA-Z0-9]+/g,"-")+"-investment-report.html";a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)}
