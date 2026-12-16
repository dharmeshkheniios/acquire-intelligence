import React,{useState} from "react";
import {Pencil,Trash2} from "lucide-react";
import {money,type Contact,type Property} from "./data";
import {agenda,communication,ongoing,today,type Activity} from "./lib/activities";

export default function FollowUps({properties,contacts,p,items,save,select,open}:{
  properties:Property[];contacts:Contact[];p:Property;items:Activity[];
  save:React.Dispatch<React.SetStateAction<Activity[]>>;select:(id:string)=>void;open:(p:Property)=>void;
}){
  const date=today();
  const blank:Activity={id:"",propertyId:p.id,contactId:"",title:"",date,type:"Follow-up",amount:0,status:"Open"};
  const [draft,edit]=useState(blank);
  const [view,filter]=useState("Open");
  const [only,limit]=useState(false);
  const [message,notify]=useState("");
  const offer=draft.type==="Offer";
  const messageLog=communication(draft.type);
  const patch=(next:Partial<Activity>)=>{notify("");edit(d=>({...d,...next}))};
  const scope=items.filter(item=>!only||item.propertyId===p.id);
  const rows=agenda(scope,view,date);
  function submit(e:React.FormEvent){
    e.preventDefault();
    if(!draft.title.trim())return notify("Enter the next action or offer terms.");
    const item={...draft,title:draft.title.trim(),id:draft.id||crypto.randomUUID()};
    save(old=>[item,...old.filter(x=>x.id!==item.id)]);
    edit(blank);
    filter(communication(item.type)?"Communications":ongoing(item)?"Open":"Completed");
    notify(messageLog?"Communication logged.":"Entry recorded.");
  }
  return <>
    <div className="pagehead"><div><h1>Follow-ups & offers</h1>
      <p className="muted">Track next steps, inspections, offers and communications. Dates use Sydney time.</p></div>
      <button className="btn" onClick={()=>open(p)}>View {p.address}</button>
    </div>
    <div className="detailgrid" style={{alignItems:"start"}}>
      <section className="panel">
        <div className="panelhead"><h2>Action list</h2>
          <select aria-label="Activity filter" value={view} onChange={e=>filter(e.target.value)}>
            {["Open","Due now","Offers","Communications","Completed"].map(v=><option key={v} value={v}>{v} ({agenda(scope,v,date).length})</option>)}
          </select>
        </div>
        <div className="panelbody stack">
          <label className="checkline"><input type="checkbox" checked={only} onChange={e=>limit(e.target.checked)}/> Only {p.address}</label>
          {!rows.length&&<p className="muted">No entries in this view. Add an action or change the filter.</p>}
          {rows.map(item=>{
            const property=properties.find(x=>x.id===item.propertyId);
            const contact=contacts.find(c=>c.id===item.contactId);
            const isOffer=item.type==="Offer";
            return <article key={item.id} className="border-t pt-4">
              <div className="flex justify-between gap-2 flex-wrap">
                <b>{item.type}{isOffer?" · "+money(item.amount):""}</b>
                <span className={ongoing(item)&&item.date<date?"negative":"muted"}>
                  {ongoing(item)?item.date<date?"Overdue · ":item.date===date?"Today · ":"Due ":""}{item.date}
                </span>
              </div>
              <button className="propertylink mt-2" disabled={!property} onClick={()=>property&&open(property)}>{property?.address??"Property removed"}</button>
              <p className="my-2 break-words">{item.title}</p>
              <p className="muted small mb-3">{contact?contact.name+" · ":""}{item.status}</p>
              <div className="btns">
                {!isOffer&&!communication(item.type)&&<button className="btn" onClick={()=>save(old=>old.map(a=>a.id===item.id?{...a,status:ongoing(a)?"Done":"Open"}:a))}
                  disabled={draft.id===item.id}>{ongoing(item)?"Mark complete":"Reopen"}</button>}
                <button className="btn" onClick={()=>{edit(item);select(item.propertyId);notify("")}}><Pencil size={14}/> Edit</button>
                <button className="iconbtn" aria-label={"Delete "+item.title} onClick={()=>{
                  if(!confirm("Delete this activity?"))return;
                  save(old=>old.filter(a=>a.id!==item.id));if(draft.id===item.id)edit(blank);
                }}><Trash2 size={16}/></button>
              </div>
            </article>;
          })}
        </div>
      </section>
      <form onSubmit={submit} className="panel">
        <div className="panelhead"><h2>{draft.id?"Edit entry":offer?"Record offer":messageLog?"Log communication":"New action"}</h2></div>
        <div className="panelbody stack">
          <label>Property<select value={draft.propertyId} onChange={e=>{select(e.target.value);patch({propertyId:e.target.value,contactId:""})}}>
            {properties.map(x=><option key={x.id} value={x.id}>{x.address}, {x.city}</option>)}</select></label>
          <label>Activity<select value={draft.type} onChange={e=>{
            const type=e.target.value as Activity["type"];
            patch({type,amount:0,status:type==="Offer"?"Draft":communication(type)?"Done":"Open"});
          }}>
            {["Follow-up","Inspection","Due diligence","Offer","Call","SMS","Email"].map(t=><option key={t}>{t}</option>)}</select></label>
          <label>Contact<select value={draft.contactId} onChange={e=>patch({contactId:e.target.value})}>
            <option value="">No contact</option>
            {contacts.filter(c=>!c.propertyId||c.propertyId===draft.propertyId).map(c=><option key={c.id} value={c.id}>{c.name} · {c.role}</option>)}</select></label>
          {offer&&<>
            <label>Offer amount (AUD)<input required className="field" type="number" min="1" step="1" max="999999999" value={draft.amount||""} onChange={e=>patch({amount:Number(e.target.value)})}/></label>
            <label>Offer status<select value={draft.status} onChange={e=>patch({status:e.target.value as Activity["status"]})}>
              {["Draft","Sent","Accepted","Declined","Withdrawn"].map(t=><option key={t}>{t}</option>)}</select></label>
          </>}
          <label>{offer?"Offer terms":messageLog?"Conversation summary":"Next action"}<textarea required maxLength={500} rows={3} value={draft.title} onChange={e=>patch({title:e.target.value})}/></label>
          <label>{offer?"Response due":messageLog?"Contact date":"Due date"}<input className="field" type="date" required max={messageLog?date:undefined} value={draft.date} onChange={e=>patch({date:e.target.value})}/></label>
          {messageLog&&<p className="note">Record a conversation or message that already took place.</p>}
          {offer&&<p className="note">Recording an offer leaves the purchase model and pipeline stage unchanged.</p>}
          <div className="btns"><button type="submit" className="btn primary">{draft.id?"Save changes":offer?"Record offer":messageLog?"Log communication":"Add action"}</button>
            {draft.id&&<button type="button" className="btn" onClick={()=>edit(blank)}>Cancel</button>}</div>
          <p role="status" className="note">{message}</p>
        </div>
      </form>
    </div>
  </>;
}
