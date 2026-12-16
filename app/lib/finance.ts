export interface ResaleInputs { price:number; sale:number; repairs:number; fixedCosts:number; purchaseRate:number; sellingRate:number; targetRoi:number }
export interface RentalInputs { price:number; repairs:number; acquisitionCosts:number; weeklyRent:number; vacancyWeeks:number; annualExpenses:number; managementRate:number; depositRate:number; interestRate:number; termYears:number; loanType:"Interest only"|"Principal & interest" }
export function defaultResaleInputs(property: { price: number; arv: number; repairs: number; other: number }): ResaleInputs {
  return {
    price: property.price, sale: property.arv, repairs: property.repairs, fixedCosts: property.other,
    purchaseRate: 0, sellingRate: 0, targetRoi: 15,
  };
}
export const nz=(n:number)=>Number.isFinite(n)?Math.max(0,n):0;
export function resale(p:ResaleInputs){
 const price=nz(p.price),sale=nz(p.sale),repairs=nz(p.repairs),fixed=nz(p.fixedCosts),purchaseRate=nz(p.purchaseRate)/100,sellRate=nz(p.sellingRate)/100,target=nz(p.targetRoi)/100;
 const purchasing=price*purchaseRate,selling=sale*sellRate,total=price+purchasing+repairs+fixed+selling,profit=sale-total;
 const maxOffer=Math.max(0,(sale/(1+target)-repairs-fixed-selling)/(1+purchaseRate));
 const breakEven=sellRate<1?(price+purchasing+repairs+fixed)/(1-sellRate):null;
 const stress=(reduction:number)=>{const s=sale*(1-Math.min(100,nz(reduction))/100);return s-(price+purchasing+repairs+fixed+s*sellRate)};
 return {total,profit,roi:total?profit/total*100:0,maxOffer,breakEven,purchasing,selling,stress10:stress(10),stress20:stress(20)};
}
export function rental(p:RentalInputs){
 const price=nz(p.price),deposit=Math.min(100,nz(p.depositRate))/100,loan=price*(1-deposit),cash=price*deposit+nz(p.repairs)+nz(p.acquisitionCosts),gross=nz(p.weeklyRent)*52,effective=nz(p.weeklyRent)*(52-Math.min(52,nz(p.vacancyWeeks))),management=effective*Math.min(100,nz(p.managementRate))/100,noi=effective-management-nz(p.annualExpenses);
 const monthly=nz(p.interestRate)/1200,n=Math.max(1,Math.round(nz(p.termYears)*12));
 const debt=p.loanType==="Interest only"?loan*monthly*12:monthly===0?loan/n*12:loan*monthly/(1-Math.pow(1+monthly,-n))*12;
 const annualCash=noi-debt;
 return {loan,cash,gross,effective,management,noi,debt,annualCash,weeklyCash:annualCash/52,grossYield:price?gross/price*100:0,netYield:price?noi/price*100:0,cashOnCash:cash?annualCash/cash*100:0};
}
export type Evidence={id:string;kind:"Reported sale"|"Current-value estimate"|"Listing price"|"After-renovation estimate"|"Market reference";address:string;value:number;date:string;url:string;note:string;similar:boolean};
export function evidenceSummary(items:Evidence[]){
 const eligible=items.filter(x=>x.kind==="Reported sale"&&x.similar&&x.value>0&&x.date&&x.url);
 const v=eligible.map(x=>x.value).sort((a,b)=>a-b);
 return {number:v.length,median:v.length?(v[Math.floor((v.length-1)/2)]+v[Math.floor(v.length/2)])/2:null,low:v[0]??null,high:v.at(-1)??null,confidence:v.length>=5?"Reviewable sample":v.length>=3?"Limited sample":"Insufficient evidence"};
}
export const riskCategories=["Flood","Bushfire","Heritage","Zoning","Building condition","Title & encumbrances","Market & valuation","Financing","Renovation budget"] as const;
export type Risk={status:"Unverified"|"No known issue"|"Review needed"|"High risk";source:string;note:string;date:string};
export type RiskRecord=Record<string,Risk>;
export const defaultRisk=():Risk=>({status:"Unverified",source:"",note:"",date:""});
export function riskSummary(risks:RiskRecord){return riskCategories.reduce((a,k)=>{const r=risks[k];if(!r||r.status==="Unverified"||!r.source||!r.date)a.unverified++;else if(r.status==="High risk")a.high++;else if(r.status==="Review needed")a.review++;else a.clear++;return a},{unverified:0,high:0,review:0,clear:0})}
