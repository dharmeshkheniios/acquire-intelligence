"use client";

import { useState } from "react";
import { money, type Property } from "./data";
import { development, developmentLimits, stressFeasibility, stressLimits,
  type DevelopmentInputs, type StressInputs } from "./lib/research";

const stressLabels: Record<keyof StressInputs, string> = {
  purchase:"Purchase (AUD)",resale:"Resale assumption (AUD)",renovation:"Renovation (AUD)",
  fixedCosts:"Other fixed costs (AUD)",sellingRate:"Selling fee (%)",loan:"Loan balance (AUD)",
  interestRate:"Interest rate (%)",months:"Holding period (months)",monthlyHolding:"Monthly holding costs (AUD)",
  saleDrop:"Sale price reduction (%)",renovationOverrun:"Renovation overrun (%)",
  extraMonths:"Additional months",rateRise:"Interest rate rise (percentage points)",
};
const developmentLabels: Record<keyof DevelopmentInputs,string> = {
  acquisition:"Acquisition incl. closing (AUD)",construction:"Build and site costs (AUD)",professionalFees:"Approvals and professional fees (AUD)",
  contingencyRate:"Construction contingency (%)",financeAndHolding:"Finance and holding (AUD)",sellingRate:"Selling fee (%)",
  units:"Proposed dwellings or lots",salePerUnit:"Sale assumption per dwelling or lot (AUD)",
};

function Fields<K extends string>({ values, labels, limits, change }: {
  values: Record<K,number>; labels: Record<K,string>; limits: Record<K,number>; change: (key:K,value:number)=>void;
}) {
  return <div className="formgrid">{(Object.keys(labels) as K[]).map(key=>
    <label key={key}>{labels[key]}<input className="field" type="number" min={key==="units"?1:0} step={key==="units"?1:"any"} max={limits[key]}
      value={values[key]} onChange={e=>{
        const minimum = key==="units" ? 1 : 0;
        const number = Math.min(limits[key],Math.max(minimum,Number(e.target.value)||0));
        change(key,key==="units"?Math.floor(number):number);
      }}/></label>
  )}</div>;
}

export default function AdvancedFeasibility({ property }: {property:Property}) {
  const [tab,setTab] = useState<"stress"|"development">("stress");
  const [stress,setStress] = useState<StressInputs>({
    purchase:property.price,resale:property.arv,renovation:property.repairs,fixedCosts:property.other,
    sellingRate:0,loan:0,interestRate:6.5,months:6,monthlyHolding:0,saleDrop:10,
    renovationOverrun:15,extraMonths:3,rateRise:1,
  });
  const [project,setProject] = useState<DevelopmentInputs>({
    acquisition:property.price,construction:0,professionalFees:0,contingencyRate:10,financeAndHolding:0,sellingRate:0,units:2,salePerUnit:0,
  });
  const scenarios = stressFeasibility(stress);
  const dev = development(project);
  return <section className="panel mt-4">
    <div className="panelhead"><h2>Advanced feasibility</h2><div className="btns">
      <button type="button" className="btn" aria-pressed={tab==="stress"} onClick={()=>setTab("stress")}>Resale stress test</button>
      <button type="button" className="btn" aria-pressed={tab==="development"} onClick={()=>setTab("development")}>Development</button>
    </div></div>
    <div className="panelbody stack">
      {tab==="stress"?<>
        <p className="muted">The model starts with your existing other-cost total. Remove any financing, holding or selling costs already included there before entering those costs separately.</p>
        <Fields values={stress} labels={stressLabels} limits={stressLimits} change={(key,value)=>setStress(p=>({...p,[key]:value}))}/>
        <div className="tablewrap"><table>
          <thead><tr><th>Scenario</th><th>Resale</th><th>Total cost</th><th>Projected profit</th><th>Break-even sale</th></tr></thead>
          <tbody>{Object.entries(scenarios).map(([label,r])=><tr key={label}>
            <td>{label==="base"?"Base":"Combined downside"}</td><td>{money(r.price)}</td><td>{money(r.cost)}</td>
            <td>{money(r.profit)}</td><td>{money(r.breakEven)}</td></tr>)}</tbody>
        </table></div>
      </>:<>
        <p className="muted">Model a subdivision or build with your own unit count and sale assumptions. Verify permitted use, minimum lots, services, contributions and approval costs before relying on the result.</p>
        <Fields values={project} labels={developmentLabels} limits={developmentLimits} change={(key,value)=>setProject(p=>({...p,[key]:value}))}/>
        {project.salePerUnit>0?<div className="callout">Total cost {money(dev.totalCost)} · Projected profit {money(dev.profit)} · Break-even per unit {money(dev.breakEvenPerUnit)}</div>:
          <p className="note">Enter an expected sale price per dwelling or lot to show the projected result.</p>}
      </>}
    </div>
  </section>;
}
