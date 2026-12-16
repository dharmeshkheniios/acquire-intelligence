import { useEffect, useRef, useState, type SetStateAction } from "react";
import { doc, onSnapshot, runTransaction, serverTimestamp, type Firestore } from "firebase/firestore";
import { canEdit, type Team } from "./teams";

export function useTeamStore<T>(db:Firestore|null, team:Team|null, key:string, initial:T, error:(text:string)=>void) {
  const fallback=useRef(initial);
  const valueRef=useRef(initial);
  const known=useRef({value:initial,version:0});
  const version=useRef(0);
  const mounted=useRef(false);
  const pending=useRef<{value:T; version:number}|null>(null);
  const timer=useRef<number|undefined>(undefined);
  const busy=useRef(false);
  const readyRef=useRef(false);
  const errorRef=useRef(error);
  errorRef.current=error;
  const [value,publish]=useState(initial);
  const [ready,setReady]=useState(false);
  const id=team?.id;
  function show(next:T) {
    valueRef.current=next;
    if (mounted.current) publish(next);
  }

  async function commit() {
    if (!db || !id || busy.current || !pending.current) return;
    const write=pending.current;
    pending.current=null;
    busy.current=true;
    const reference=doc(db,"teams",id,"workspace",key);
    try {
      await runTransaction(db,async transaction=>{
        const snap=await transaction.get(reference);
        if ((snap.get("version")??0)!==write.version) throw new Error("version-conflict");
        transaction.set(reference,{value:write.value,version:write.version+1,updatedAt:serverTimestamp()});
      });
      version.current=write.version+1;
      if (version.current>=known.current.version) known.current={value:write.value,version:version.current};
      const queued=pending.current as {value:T;version:number}|null;
      if (queued) queued.version=version.current;
    } catch (failure) {
      pending.current=null;
      version.current=known.current.version;
      show(known.current.value);
      errorRef.current(failure instanceof Error && failure.message==="version-conflict" ?
        "Someone updated this section while you were editing. Your edit was not saved. Check the shared record and try again." :
        "The team change could not be saved. Check your role and connection before retrying.");
    } finally {
      busy.current=false;
      if (pending.current) void commit();
      else if (known.current.version>version.current) {
        version.current=known.current.version;
        show(known.current.value);
      }
    }
  }

  useEffect(()=>{
    if (!db || !id) return;
    mounted.current=true;
    const unsubscribe=onSnapshot(doc(db,"teams",id,"workspace",key),{includeMetadataChanges:true},snapshot=>{
      if (snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return;
      const remoteVersion=Number(snapshot.get("version")??0);
      if (remoteVersion>=known.current.version) {
        known.current={version:remoteVersion,value:snapshot.exists()?snapshot.get("value") as T:fallback.current};
      }
      readyRef.current=true;
      setReady(true);
      if (!busy.current&&!pending.current && remoteVersion>=version.current) {
        version.current=remoteVersion;
        show(known.current.value);
      }
    },()=>{
      readyRef.current=false;
      setReady(false);
      errorRef.current("This shared section could not be loaded. Check your team access.");
    });
    return ()=>{
      mounted.current=false;
      unsubscribe();
      window.clearTimeout(timer.current);
      void commit();
    };
  // The CloudGate remounts children on every workspace switch.
  },[db,id,key]);

  function set(next:SetStateAction<T>) {
    if (!team || !canEdit(team.role)) {
      errorRef.current("Your team role allows viewing only.");
      return;
    }
    if (!readyRef.current) {
      errorRef.current("Wait for this shared section to load.");
      return;
    }
    const v=typeof next==="function" ? (next as (current:T)=>T)(valueRef.current) : next;
    pending.current={value:v,version:version.current};
    show(v);
    window.clearTimeout(timer.current);
    timer.current=window.setTimeout(()=>void commit(),280);
  }
  return [value,set,ready] as const;
}
