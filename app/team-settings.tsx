"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Copy, RefreshCw, ShieldCheck } from "lucide-react";
import { teamRequest, useWorkspace } from "./lib/cloud";
import { canManageMember, canManageTeam, memberRoles, type MemberRole, type TeamDetails } from "./lib/teams";

const empty:TeamDetails={members:[],invites:[],hooks:[],deliveries:[]};

export default function TeamSettings() {
  const {team,teams,selectTeam,verifiedEmail}=useWorkspace();
  const [details,setDetails]=useState<TeamDetails>(empty);
  const [name,setName]=useState("");
  const [invite,setInvite]=useState("");
  const [role,setRole]=useState<MemberRole>("editor");
  const [code,setCode]=useState("");
  const [url,setUrl]=useState("");
  const [token,setToken]=useState<{label:string;value:string}|null>(null);
  const [busy,setBusy]=useState("");
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const admin=Boolean(team&&canManageTeam(team.role));
  const permitted=memberRoles.filter(next=>team&&canManageMember(team.role,next));
  const refresh=async ()=>{
    if (!team||!admin) return;
    const next=await teamRequest<TeamDetails>({action:"details",teamId:team.id});
    setDetails(next);
    setError("");
  };
  useEffect(()=>{
    if(!admin||!team)return;
    let current=true;
    let retry:number|undefined;
    const load=(attempt:number)=>{
      teamRequest<TeamDetails>({action:"details",teamId:team.id}).then(d=>{
        if(current){setDetails(d);setError("")}
      },()=>{
        if(!current)return;
        if(attempt===0) retry=window.setTimeout(()=>load(1),850);
        else setError("Team settings could not load. Use Refresh integration status to try again.");
      });
    };
    load(0);
    return ()=>{current=false;window.clearTimeout(retry)};
  },[team?.id,admin]);

  useEffect(()=>{
    if(!admin||!team||!details.deliveries.some(x=>x.status==="queued"||x.status==="retrying"))return;
    let current=true;
    const timer=window.setInterval(()=>{
      teamRequest<TeamDetails>({action:"details",teamId:team.id}).then(d=>{if(current)setDetails(d)},()=>{});
    },12000);
    return ()=>{current=false;clearInterval(timer)};
  },[team?.id,admin,details.deliveries]);

  async function submit(action:string,fields:Record<string,unknown>={}) {
    setBusy(action);setNotice("");setError("");
    try {
      const result=await teamRequest<{id?:string;code?:string;key?:string;deliveryId?:string}>({
        teamId:team?.id??"",action,...fields,
      });
      if ((action==="create"||action==="accept")&&result.id) {
        setName("");setCode("");selectTeam(result.id);
      } else {
        if(result.code){setToken({label:"Invitation code",value:result.code});setInvite("")}
        if(result.key){setToken({label:"Signing secret",value:result.key});setUrl("")}
        setNotice(result.deliveryId?"Test queued. Delivery history refreshes while it runs.":"Saved.");
        await refresh();
      }
    } catch (e) {
      setError(e instanceof Error?e.message:"The operation could not be completed.");
    } finally {setBusy("")}
  }
  const onForm=(action:string,fields:Record<string,unknown>)=>(event:FormEvent)=>{
    event.preventDefault();
    void submit(action,fields);
  };
  const time=(date:number)=>new Intl.DateTimeFormat("en-AU",{dateStyle:"medium",timeStyle:"short",timeZone:"Australia/Sydney"}).format(date);
  return <>
    <header className="pagehead"><div><h1>Teams & integrations</h1><p className="muted">Switch workspaces, manage team access and connect webhook receivers.</p></div></header>
    {!verifiedEmail&&<div className="callout">Use a verified Firebase email or Google sign-in to create or join a team.</div>}
    <section className="panel mb-4">
      <div className="panelhead"><h2>Workspace</h2><select aria-label="Active workspace" value={team?.id??""} onChange={e=>selectTeam(e.target.value||null)}>
        <option value="">Personal workspace</option>
        {teams.map(t=><option key={t.id} value={t.id}>{t.name} · {t.role}</option>)}
      </select></div>
      <div className="panelbody stack">
        {team&&<p><strong>{team.name}</strong> · <span className="capitalize">{team.role}</span></p>}
        {verifiedEmail&&<>
          <form className="formgrid" onSubmit={onForm("create",{name})}>
            <label>New team name<input required minLength={2} maxLength={80} className="field" value={name} onChange={e=>setName(e.target.value)}/></label>
            <button type="submit" className="btn self-end justify-self-start" disabled={!!busy}>Create team</button>
          </form>
          <p className="note">A new team starts with the published research portfolio and its own workspace. Personal contacts, documents and saved edits stay in your personal workspace.</p>
          <form className="formgrid" onSubmit={onForm("accept",{code})}>
            <label>Invitation code<input required autoComplete="off" maxLength={43} className="field" value={code} onChange={e=>setCode(e.target.value)}/></label>
            <button type="submit" className="btn self-end justify-self-start" disabled={!!busy}>Join team</button>
          </form>
        </>}
      </div>
    </section>
    <div aria-live="polite">{error&&<p className="callout negative">{error}</p>}{notice&&<p className="callout">{notice}</p>}</div>
    {token&&<section className="panel mb-4"><div className="panelbody stack">
      <label>{token.label}<input className="field" readOnly value={token.value}/></label>
      <div className="btns"><button className="btn" onClick={()=>void navigator.clipboard.writeText(token.value).then(()=>setNotice("Copied.")).catch(()=>setNotice("Select the value and copy it."))}><Copy size={16}/> Copy</button>
        <button className="btn" onClick={()=>setToken(null)}>Dismiss</button></div>
      <p className="note">{token.label==="Invitation code"?"Share this code with the intended recipient. Only their verified email can redeem it. It expires in seven days.":"Copy this once and store it in the receiving service’s secrets. The key cannot be retrieved from this screen later."}</p>
    </div></section>}
    {team&&admin&&<>
      <div className="detailgrid">
        <section className="panel">
          <div className="panelhead"><h2>Members</h2><ShieldCheck size={19}/></div>
          <div className="panelbody stack">
            <form className="stack" onSubmit={onForm("invite",{email:invite,role})}>
              <label>Invite email<input required type="email" maxLength={254} className="field" value={invite} onChange={e=>setInvite(e.target.value)}/></label>
              <label>Invitation role<select value={role} onChange={e=>setRole(e.target.value as MemberRole)}>
                {permitted.map(r=><option key={r} value={r}>{r}</option>)}
              </select></label>
              <button type="submit" className="btn primary justify-self-start" disabled={!!busy}>Generate invitation</button>
            </form>
            {details.members.map(member=><article key={member.uid} className="border-t pt-3 stack">
              <strong className="break-words">{member.email}</strong>
              {canManageMember(team.role,member.role)&&member.email!==verifiedEmail?
                <div className="btns"><select aria-label={"Role for "+member.email} disabled={!!busy} value={member.role}
                  onChange={e=>void submit("setRole",{uid:member.uid,role:e.target.value})}>
                  {permitted.map(r=><option key={r} value={r}>{r}</option>)}
                </select><button className="btn" disabled={!!busy} onClick={()=>{if(confirm("Remove this member from the team?"))void submit("removeMember",{uid:member.uid})}}>Remove</button></div>
                :<span className="muted capitalize">{member.role}</span>}
            </article>)}
            {!!details.invites.length&&<h3>Pending invitations</h3>}
            {details.invites.filter(i=>i.expiresAt>Date.now()).map(i=><div key={i.id} className="costline">
              <div className="break-all">{i.email}<br/><span className="note">{i.role} · expires {time(i.expiresAt)}</span></div>
              {canManageMember(team.role,i.role)&&<button className="btn" disabled={!!busy} onClick={()=>void submit("revokeInvite",{id:i.id})}>Revoke</button>}
            </div>)}
          </div>
        </section>
        <section className="panel">
          <div className="panelhead"><h2>Webhooks</h2><button className="btn" aria-label="Refresh integration status" onClick={()=>void refresh().catch(()=>setError("Could not refresh integration status."))}><RefreshCw size={15}/></button></div>
          <div className="panelbody stack">
            <form className="stack" onSubmit={onForm("registerHook",{url})}>
              <label>HTTPS endpoint<input required type="url" maxLength={500} className="field" placeholder="https://your-domain.com/acquire/events" value={url} onChange={e=>setUrl(e.target.value)}/></label>
              <button type="submit" className="btn primary justify-self-start" disabled={!!busy}>Register endpoint</button>
            </form>
            <p className="note">Notifications carry an event ID, workspace ID, section and version. Receiver verification and signing instructions are in the <a className="underline" target="_blank" rel="noreferrer" href="https://github.com/dharmeshkheniios/acquire-intelligence/blob/main/functions/TEAM-WEBHOOKS.md">integration guide</a>.</p>
            <button className="btn justify-self-start" disabled={!!busy} onClick={()=>void submit("selfTestHook")}>Run Firebase delivery test</button>
            {details.hooks.filter(h=>!h.probe).map(h=><article key={h.id} className="border-t pt-3">
              <b className="break-all">{h.url}</b><p className="muted capitalize">{h.state}</p>
              <div className="btns mt-2">
                {h.state==="pending"&&<button className="btn" disabled={!!busy} onClick={()=>void submit("verifyHook",{hookId:h.id})}>Verify receiver</button>}
                {h.state==="active"&&<button className="btn" disabled={!!busy} onClick={()=>void submit("testHook",{hookId:h.id})}>Send test event</button>}
                {h.state!=="disabled"&&<button className="btn" disabled={!!busy} onClick={()=>void submit("disableHook",{hookId:h.id})}>Disable</button>}
              </div>
            </article>)}
          </div>
        </section>
      </div>
      <section className="panel mt-4"><div className="panelhead"><h2>Delivery history</h2></div><div className="tablewrap">
        <table><thead><tr><th>Event</th><th>Queued (Sydney)</th><th>Status</th><th>Attempts</th><th>HTTP</th></tr></thead>
          <tbody>{details.deliveries.map(d=><tr key={d.id}>
            <td>{details.hooks.some(h=>h.id===d.hookId&&h.probe)?"Firebase self-test":d.event}</td><td>{time(d.createdAt)}</td>
            <td className="capitalize">{d.status}</td><td>{d.attempts}</td><td>{d.httpStatus??"—"}</td>
          </tr>)}</tbody></table>
        {details.deliveries.length===0&&<div className="empty">No webhook deliveries yet.</div>}
      </div></section>
    </>}
  </>;
}
