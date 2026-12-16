"use client";

import {useState} from "react";
import type {Contact,Property} from "./data";
import {parseContactCsv} from "./lib/contact-import";

export default function ContactImport({ contacts, properties, save }: {contacts:Contact[];properties:Property[];save:(csv:string)=>number}) {
  const [open,setOpen]=useState(false);
  const [csv,setCsv]=useState("");
  const [summary,setSummary]=useState<ReturnType<typeof parseContactCsv>|null>(null);
  const [status,setStatus]=useState("");
  return <section className="panel mb-4">
    <div className="panelhead"><h2>Bulk contacts</h2><button className="btn" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?"Close import":"Import contacts"}</button></div>
    {open&&<div className="panelbody stack">
      <label>Contact CSV<input type="file" accept=".csv,text/csv" onChange={async e=>{
        const file=e.target.files?.[0];if(!file)return;
        setSummary(null);setCsv("");setStatus("");
        try {
          if(file.size>100000)throw new Error("Use a CSV under 100 KB.");
          const value=await file.text();
          setSummary(parseContactCsv(value,properties,contacts));setCsv(value);
        } catch(error) {
          setStatus(error instanceof Error?error.message:"Could not read contacts.");
        }
      }}/></label>
      <p className="note">Columns are name, email, phone, role and propertyId. Only name is required. Add up to 100 contacts at a time.</p>
      {summary&&<>
        <strong>{summary.entries.length} ready to import · {summary.issues.length} skipped</strong>
        {summary.issues.length>0&&<ul className="list-disc pl-5">{summary.issues.slice(0,10).map(issue=><li key={issue}>{issue}</li>)}</ul>}
        <button className="btn primary justify-self-start" disabled={!summary.entries.length} onClick={()=>{
          try{const count=save(csv);setSummary(null);setCsv("");setStatus("Added "+count+" contacts to the workspace.");}
          catch(error){setStatus(error instanceof Error?error.message:"Could not import contacts.");}
        }}>Add contacts</button>
      </>}
      <p role="status" className="muted">{status}</p>
    </div>}
  </section>;
}
