"use client";
import React,{useEffect,useRef,useState} from "react";
import {Bookmark,CalendarPlus,Crosshair,ExternalLink,House,Minus,Plus} from "lucide-react";
import {short,money,type Property} from "./data";
import {loadMapSales,useStored} from "./lib/cloud";
import {seedEvidence} from "./lib/evidence";
import {distance,locate,priceBand,projected,saleEvidence,sheets,type Point,type Sale} from "./lib/interest";
import "./interest-map.css";

type Props={properties:Property[]; property:Property; select:(id:string)=>void; watch:boolean;
  toggle:()=>void; open:()=>void; plan:()=>void};
type Row = Sale & {metres:number; band:number; number:number};
const colors=["#1565c0","#aa5100","#7436ae"];
const distanceLabel=(metres:number)=>metres<1000?metres+" m":(metres/1000).toFixed(2)+" km";
const swatch=(band:number)=>({ "--tone":colors[band] } as React.CSSProperties);
const clamp=(n:number,r:number)=>Math.min(r,Math.max(-r,n));

function Canvas({subject,rows,extent,sheet,selected,pick}:{
  subject:Point & {address:string};rows:Row[];extent:Point[];sheet:keyof typeof sheets;
  selected?:string;pick:(row:Row)=>void;
}){
  const box=useRef<HTMLDivElement>(null);
  const drag=useRef<{x:number;y:number}|null>(null);
  const [size,resize]=useState({w:640,h:530});
  const [{zoom,x,y},move]=useState({zoom:1,x:0,y:0});
  const [failed,fail]=useState(false);
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>resize({w:entry.contentRect.width,h:entry.contentRect.height}));
    observer.observe(box.current!);
    return ()=>observer.disconnect();
  },[]);
  const map=sheets[sheet],{w,h}=size;
  const points=[subject,...extent].map(projected);
  const xs=points.map(p=>p.x), ys=points.map(p=>p.y);
  const left=Math.min(...xs),top=Math.max(...ys),right=Math.max(...xs),bottom=Math.min(...ys);
  const width=Math.max(1,w-115),height=Math.max(1,h-145);
  const minScale=Math.max(w/map.w,h/map.h);
  const base=Math.max(minScale,Math.min(width/Math.max(right-left,270),height/Math.max(top-bottom,240)));
  const scale=Math.max(minScale,base*zoom);
  const cx=(left+right)/2,cy=(top+bottom)/2;
  const dx=clamp((map.x-cx+x)*scale,Math.max(0,(map.w*scale-w)/2));
  const dy=clamp((cy-map.y+y)*scale,Math.max(0,(map.h*scale-h)/2));
  const screen=(p:Point)=>{
    const {x,y}=projected(p);
    return {left:w/2+dx+(x-map.x)*scale,top:h/2+dy-(y-map.y)*scale};
  };
  const pin=screen(subject);
  const offset=Math.max(-pin.left+75,Math.min(0,w-pin.left-75));
  const occupied=[pin];
  function overlaps(p:typeof pin){
    if(occupied.some(o=>Math.hypot(o.left-p.left,o.top-p.top)<39))return true;
    if(Math.abs(pin.left+offset-p.left)<91&&Math.abs(pin.top-45-p.top)<34)return true;
    return p.left>w-73&&p.top>h-154 || p.top>h-62&&p.left<168;
  }
  const markers=rows.map(row=>{
    const pt=screen(row);
    let label=pt;
    // Displace overlapping buttons only. Keep price halos at their true coordinates.
    if(pt.left>0&&pt.top>0&&pt.left<w&&pt.top<h&&overlaps(pt)){
      for(let i=0;i<180;i++){
        const r=13+Math.floor(i/18)*13,t=i*Math.PI/9;
        const pos={left:pt.left+r*Math.cos(t),top:pt.top+r*Math.sin(t)};
        if(pos.left>22&&pos.left<w-22&&pos.top>22&&pos.top<h-22&&!overlaps(pos)){
          label=pos;
          break;
        }
      }
    }
    occupied.push(label);
    return {row,pt,label};
  });
  function reset(){move({zoom:1,x:0,y:0})}
  function change(factor:number){
    const next=Math.max(minScale,Math.min(base*6,scale*factor));
    move({zoom:next/base,x:dx/scale-map.x+cx,y:dy/scale+map.y-cy});
  }
  useEffect(()=>{
    const current=rows.find(r=>r.id===selected);
    if(!current)return;
    const pt=screen(current);
    if(pt.left<40||pt.left>w-40||pt.top<45||pt.top>h-45){
      const dest=projected(current);
      move(prev=>({...prev,x:cx-dest.x,y:dest.y-cy}));
    }
  },[selected]);
  const pixelsPerMetre=scale/Math.cos(subject.lat*Math.PI/180);
  const bar=[1000,500,200,100,50,20,10,5,2,1].find(d=>d*pixelsPerMetre<96)??1;
  return <div className="im-canvas" ref={box} role="region" aria-label={"Sale map around "+subject.address}
    tabIndex={0} onKeyDown={e=>{
      if(e.key==="Home")reset();
      if(e.key==="+"||e.key==="=")change(1.4);
      if(e.key==="-")change(1/1.4);
      if(e.key.startsWith("Arrow")){
        e.preventDefault();
        move({zoom,x:x+((e.key==="ArrowLeft"?1:e.key==="ArrowRight"?-1:0)*60/scale),
          y:y+((e.key==="ArrowUp"?1:e.key==="ArrowDown"?-1:0)*60/scale)});
      }
    }}
    onPointerDown={e=>{
      if((e.target as HTMLElement).closest("button")||e.button!==0||!e.isPrimary)return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current={x:e.clientX-dx,y:e.clientY-dy};
    }}
    onPointerMove={e=>{
      if(!drag.current||!e.currentTarget.hasPointerCapture(e.pointerId))return;
      move({zoom,x:(e.clientX-drag.current.x)/scale-map.x+cx,y:(e.clientY-drag.current.y)/scale+map.y-cy});
    }} onLostPointerCapture={()=>{drag.current=null}}>
    <img draggable={false} alt="" src={"/"+sheet+".webp"} onError={()=>fail(true)}
      style={{width:map.w*scale,height:map.h*scale,left:w/2+dx,top:h/2+dy}}/>
    {failed?<div className="im-error">Map image unavailable. Use the sale list or reload the page.</div>:<>
      {markers.map(({row,pt})=><i key={row.id} className="im-blob" style={{...swatch(row.band),...pt}}/>)}
      <svg className="im-lines" width={w} height={h} aria-hidden="true">
        {markers.map(({row,pt,label})=><line key={row.id} stroke={colors[row.band]} strokeWidth={2}
          x1={pt.left} y1={pt.top} x2={label.left} y2={label.top}/>)}
      </svg>
      {markers.map(({row,label})=><button key={row.id} className="im-dot"
        title={row.address+" · "+money(row.price)} aria-label={"Show "+row.address+" "+short(row.price)}
        aria-pressed={row.id===selected} onClick={()=>pick(row)} style={{...swatch(row.band),...label}}>{row.number}</button>)}
      <button className="im-pin" style={pin} onClick={reset} aria-label={"Fit sales around "+subject.address}>
        <House size={17}/><span style={{left:offset}}>{subject.address}</span>
      </button>
      <div className="im-tools">
        <button aria-label="Zoom in" disabled={scale>=base*6} onClick={()=>change(1.45)}><Plus size={17}/></button>
        <button aria-label="Zoom out" disabled={scale<=minScale} onClick={()=>change(1/1.45)}><Minus size={17}/></button>
        <button aria-label="Fit all sales" title="Fit all sales" onClick={reset}><Crosshair size={17}/></button>
      </div>
      <div className="im-scale"><span style={{width:bar*pixelsPerMetre}}/>{distanceLabel(bar)}</div>
    </>}
  </div>;
}

export default function InterestMap(props:Props){
  const {property:p,properties,select,watch,toggle,open,plan}=props;
  const [snapshot,set]=useState<Awaited<ReturnType<typeof loadMapSales>>>();
  const [error,failed]=useState(false),[attempt,retry]=useState(0);
  const [ev,save,ready]=useStored("evidence",seedEvidence);
  const [radius,range]=useState(0),[band,filter]=useState(-1),[selected,pick]=useState("");
  const [same,match]=useState(false);
  useEffect(()=>{
    let live=true;
    loadMapSales().then(s=>{if(live)set(s)}).catch(()=>{if(live)failed(true)});
    return ()=>{live=false};
  },[attempt]);
  const subject=locate(p);
  const leura=subject?.address==="30 Leura Road";
  const metres=radius||(leura?500:2000);
  const sheet=leura&&metres===500?"leura":subject?.city==="Orange"?"orange":"bathurst";
  const cuts=sheet==="leura"?[450000,500000]:[650000,725000];
  const labels=["Under "+short(cuts[0]),short(cuts[0])+" to <"+short(cuts[1]),short(cuts[1])+"+"];
  const nearby=(snapshot?.sales??[]).map(s=>({...s,metres:subject?distance(subject,s):Infinity,band:priceBand(s.price,cuts)}))
    .filter(s=>s.metres<=metres&&(!same||s.beds===p.beds&&s.baths===p.baths))
    .sort((a,b)=>a.metres-b.metres).map((s,i)=>({...s,number:i+1}));
  const rows=nearby.filter(s=>band===-1||s.band===band);
  const active=rows.find(r=>r.id===selected)??rows[0];
  const saved=active&&ev[p.id]?.some(e=>e.url===active.url);
  function choose(row:Row){
    pick(row.id);
    const el=document.getElementById("sale-"+row.id);
    if(el?.parentElement)el.parentElement.scrollTop=el.offsetTop-el.parentElement.clientHeight/2+el.clientHeight/2;
  }
  function reset(){filter(-1);pick("")}
  return <div className="im">
    <header className="pagehead"><div><h1>Interest map</h1><p className="muted">Explore reported house sales around your property.</p></div>
      <div className="btns">
        <button className="btn" onClick={toggle}><Bookmark size={16} fill={watch?"currentColor":"none"}/>{watch?"Saved":"Save to watchlist"}</button>
        <button className="btn primary" onClick={plan}><CalendarPlus size={16}/> Plan follow-up</button>
      </div>
    </header>
    <div className="panel">
      <div className="im-top">
        <select aria-label="Map property" value={p.id} onChange={e=>{select(e.target.value);range(0);reset();match(false)}}>
          {properties.map(x=><option key={x.id} value={x.id}>{x.address}, {locate(x)?.city??x.city}{!locate(x)?" (unmapped)":""}</option>)}
        </select>
        <button className="im-link" onClick={open}>View property</button>
        <select aria-label="Sales radius" value={metres} onChange={e=>{range(Number(e.target.value));reset()}}>
          {[500,1000,2000,5000].map(d=><option key={d} value={d}>Within {d===500?"500 m":d/1000+" km"}</option>)}
        </select>
        <label><input type="checkbox" checked={same} onChange={e=>{match(e.target.checked);reset()}}/> {p.beds} bed · {p.baths} bath only</label>
      </div>
      {!subject?<div className="empty">No confirmed address point for this property. Select a mapped Orange or Bathurst property above.</div>:
      error?<div className="empty">Sales could not be loaded. <button className="btn" onClick={()=>{failed(false);retry(attempt+1)}}>Retry</button></div>:
      !snapshot?<div className="empty" role="status">Loading the sales snapshot…</div>:<>
        <div className="im-bands">
          {["All prices",...labels].map((label,i)=><button key={label} aria-pressed={band===i-1} onClick={()=>{filter(i-1);pick("")}}>
            {i>0&&<i style={{background:colors[i-1]}}/>}{label} <b>{i===0?nearby.length:nearby.filter(s=>s.band===i-1).length}</b>
          </button>)}
        </div>
        <div className="im-layout">
          <Canvas key={p.id+":"+metres+":"+same} subject={subject} rows={rows} extent={nearby} sheet={sheet} selected={active?.id} pick={choose}/>
          <section className="im-list">
            {active?<><div className="im-detail" aria-live="polite">
              <div><b>{money(active.price)}</b> <span>Sold {active.month}</span></div>
              <h2>{active.address}, {active.city}</h2>
              <p>{distanceLabel(active.metres)} away · {active.beds} bed · {active.baths} bath{active.land?" · "+active.land+" m²":""}</p>
              <div><a href={active.url} target="_blank" rel="noreferrer">Sale source <ExternalLink size={13}/></a>
                <button disabled={!ready||saved} onClick={()=>save(prev=>({...prev,[p.id]:[...(prev[p.id]??[]),saleEvidence(active,snapshot.asOf)]}))}>
                  {saved?"In evidence":"Add to evidence"}</button></div>
            </div>
            <h3>{rows.length} {rows.length===1?"sale":"sales"} · nearest first</h3>
            <div className="im-rows">{rows.map(s=><button id={"sale-"+s.id} key={s.id} onClick={()=>choose(s)} aria-pressed={s.id===active.id}>
              <i style={swatch(s.band)}>{s.number}</i><span>{s.address}<small>{distanceLabel(s.metres)} · {s.month}</small></span>
              <strong>{short(s.price)}</strong>
            </button>)}</div></>:<div className="empty">No recorded sales match these filters.
              <button className="btn mt-4" onClick={()=>{range(5000);match(false);reset()}}>Show all within 5 km</button></div>}
          </section>
        </div>
        <footer>Colours show individual sale prices in AUD. Blank areas have no matching observations. Proximity alone doesn’t establish comparable value.
          <br/>Research snapshot {snapshot.asOf} · {snapshot.sales.length} sales · Select comparable sales in Intelligence → Evidence.
          <br/>Adapted from © State of NSW (Spatial Services) <a href="https://data.nsw.gov.au/data/dataset/nsw-basemap" target="_blank" rel="noreferrer">Base Map</a> and <a href="https://portal.spatial.nsw.gov.au/server/rest/services/NSW_Geocoded_Addressing_Theme/MapServer/1" target="_blank" rel="noreferrer">address points</a> · <a href="https://creativecommons.org/licenses/by/3.0/au/" target="_blank" rel="noreferrer">CC BY 3.0 AU</a>
        </footer>
      </>}
    </div>
  </div>;
}
