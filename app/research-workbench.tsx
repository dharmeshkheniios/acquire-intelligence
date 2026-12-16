"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowUpRight, Search } from "lucide-react";
import { money, type Property } from "./data";
import { researchRequest } from "./lib/cloud";
import {downloadReport,researchReportHtml} from "./lib/report";
import type { AddressRecord, PlanningResult, PropertyResearch } from "./lib/research";

const planningPortal = "https://www.planningportal.nsw.gov.au/spatialviewer/";
type RankedListing = { id:string;address:string;suburb:string;guide:number;observedAt:string;bedrooms:number };

function Source({ href, children }: { href: string; children: ReactNode }) {
  return <a className="inline-flex items-center gap-1 underline" href={href} target="_blank" rel="noreferrer">{children}<ArrowUpRight size={13}/></a>;
}

export function AddressResearch({ save }: { save: (record: AddressRecord) => void }) {
  const [query, setQuery] = useState("");
  const [suburb, setSuburb] = useState("");
  const [budget, setBudget] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [addresses, setAddresses] = useState<AddressRecord[]>([]);
  const [ranked, setRanked] = useState<RankedListing[]>([]);
  const [selected, setSelected] = useState("");
  async function run(action: "address" | "discover", e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setAddresses([]);
    setRanked([]);
    setSelected("");
    try {
      if (action === "address") {
        const result = await researchRequest<{results:AddressRecord[]}>({action,q:query});
        setAddresses(result.results);
        if (!result.results.length) setMessage("No NSW address matched. Include the street number, full street type and suburb or postcode.");
      } else {
      const result = await researchRequest<{results:RankedListing[]}>({action,suburb,...(budget ? {budget:Number(budget)} : {})});
        setRanked(result.results);
        setMessage(result.results.length ? "Published listing guides, lowest first. Confirm asking price and availability." : "No published listings match these criteria.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Search is unavailable. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return <section className="panel mb-4">
    <div className="panelhead"><h2>NSW property discovery</h2></div>
    <div className="panelbody stack">
      <form onSubmit={e=>void run("address",e)} className="formgrid">
        <label>NSW street address<input className="field" required maxLength={120} placeholder="30 Leura Road, Orange" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <button className="btn primary self-end justify-self-start" disabled={busy}><Search size={16}/> Find address</button>
      </form>
      <form onSubmit={e=>void run("discover",e)} className="btns border-t pt-3">
        <input className="field" aria-label="Listing suburb" placeholder="Listing suburb" maxLength={55} value={suburb} onChange={e=>setSuburb(e.target.value)}/>
        <input className="field" type="number" min={1} max={1e9} aria-label="Maximum purchase budget" placeholder="Maximum guide (AUD)" value={budget} onChange={e=>setBudget(e.target.value)}/>
        <button className="btn" disabled={busy}>Find research listings</button>
      </form>
      <p aria-live="polite" className="muted">{busy ? "Searching…" : message}</p>
      {[...addresses.map(a=>({id:a.id,label:a.address+", "+a.suburb+" "+(a.postcode??"")})),
        ...ranked.map(a=>({id:a.id,label:a.address+", "+a.suburb+" · "+money(a.guide)}))].map(r=>(
        <button type="button" key={r.id} className="btn justify-self-start" aria-pressed={selected===r.id}
          onClick={()=>setSelected(r.id)}>{r.label}</button>
      ))}
      {selected && <ResearchRecord key={selected} id={selected} save={save} autoLoad/>}
    </div>
  </section>;
}

export function ResearchRecord({ id, save, autoLoad = false }: {
  id: string; save?: (address: AddressRecord) => void; autoLoad?: boolean;
}) {
  const [record, setRecord] = useState<PropertyResearch | null>(null);
  const [planning, setPlanning] = useState<PlanningResult | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  async function load(planningCheck = false) {
    setBusy(planningCheck ? "Checking NSW planning layers…" : "Loading property evidence…");
    setMessage("");
    try {
      if (planningCheck) setPlanning(await researchRequest<PlanningResult>({action:"planning",id}));
      else setRecord(await researchRequest<PropertyResearch>({action:"property",id}));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the record.");
    } finally {
      setBusy("");
    }
  }
  useEffect(()=>{
    if (autoLoad) void load();
    // The parent keys this component by address ID, so each selection loads once.
  }, [autoLoad, id]);
  return <>
    <div className="btns">
      <button type="button" className="btn" disabled={!!busy} onClick={()=>void load()}>
        {record ? "Load evidence again" : "Load property evidence"}
      </button>
      <button type="button" className="btn" disabled={!!busy} onClick={()=>void load(true)}>Check planning layers</button>
      {record&&<button type="button" className="btn" onClick={()=>downloadReport(record.address,researchReportHtml(record,planning))}>Download research report</button>}
      {save && record && <button type="button" className="btn primary" onClick={()=>save(record.address)}>Open in workspace</button>}
    </div>
    <p role="status" className="note">{busy || message}</p>
    {record && <div className="stack">
      <h3>{record.address.address}, {record.address.suburb} NSW {record.address.postcode}</h3>
      <Source href={record.address.sourceUrl}>NSW address verification</Source>
      <p className="muted">
        {record.facts ? <>{record.facts.bedrooms} beds · {record.facts.bathrooms} baths · {record.facts.landArea} m²
          {record.facts.sourceUrl && <> · <Source href={record.facts.sourceUrl}>Listing facts</Source></>}</>
          : "Bedrooms, bathrooms and land area are unavailable for this address."}
      </p>
      {record.guide && <div>Advertised guide {money(record.guide.amount)} · observed {record.guide.checkedAt}
        {record.guide.sourceUrl && <> · <Source href={record.guide.sourceUrl}>Guide source</Source></>}</div>}
      <div className="callout">
        <strong>{record.value ? money(record.value.low)+" to "+money(record.value.high) : "Insufficient evidence for an as-is range"}</strong>
        {record.value && <> · {record.value.count} close matches, {record.value.confidence.toLowerCase()}. Range derived from the middle half of sale prices with a minimum 3% spread on each side of the median.</>}
        <div>Condition and renovations require inspection. An after-renovation figure needs separate evidence.</div>
        {record.publishedResaleScenario !== null && <div>Existing editable resale scenario {money(record.publishedResaleScenario)}</div>}
      </div>
      {record.sales.length > 0 && <div className="tablewrap">
        <table><caption className="text-left p-2">Nearby reported sales · snapshot {record.saleSnapshot}</caption>
          <thead><tr><th>Address</th><th>Sold</th><th>Price</th><th>Distance</th><th>Match</th></tr></thead>
          <tbody>{record.sales.map(s=><tr key={s.id}>
            <td><Source href={s.url}>{s.address}</Source><div className="note">{s.beds} beds · {s.baths} baths{s.land ? " · "+s.land+" m²" : ""}</div></td>
            <td>{s.month}</td><td>{money(s.price)}</td><td>{s.distanceMetres} m</td><td>{s.match}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {!record.sales.length && <p className="muted">The current sales snapshot has no nearby records for this address.</p>}
    </div>}
    {planning && <div className="stack">
      <h3>NSW planning screening</h3>
      {planning.layers.map(layer=><div key={layer.name} className="border-b pb-2">
        <Source href={layer.sourceUrl}>{layer.name}</Source> · {layer.status}
        {layer.labels.map(label=><p key={label}>{label}</p>)}
      </div>)}
      <p className="note">Checked {new Date(planning.checkedAt).toLocaleString("en-AU",{timeZone:"Australia/Sydney"})} Sydney time. The screen checks the address point. Confirm the whole parcel using the <Source href={planningPortal}>NSW Spatial Viewer</Source> and the council planning certificate.</p>
    </div>}
  </>;
}

export function PropertyEvidence({ property }: { property: Property }) {
  return <section className="panel mb-4">
    <div className="panelhead"><h2>Address, sales and planning</h2></div>
    <div className="panelbody stack"><ResearchRecord id={property.id}/></div>
  </section>;
}
