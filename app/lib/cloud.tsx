"use client";
import React,{createContext,useContext,useEffect,useRef,useState} from "react";
import {parseSnapshot} from "./interest";
import {FirebaseError,initializeApp,getApps,getApp} from "firebase/app";
import {getAuth,GoogleAuthProvider,onAuthStateChanged,signInWithEmailAndPassword,signInWithPopup,createUserWithEmailAndPassword,signOut,User} from "firebase/auth";
import {getFirestore,collection,doc,getDoc,onSnapshot,serverTimestamp,setDoc,type Timestamp} from "firebase/firestore";
import {getFunctions,httpsCallable} from "firebase/functions";
import type {AssessmentResult} from "./property-assessment";
import {demoStorageKey,demoWorkspace,type WorkspaceData} from "./demo-workspace";
import {benchmarkDocument,benchmarkOperators,benchmarkRefreshRequests,type BenchmarkSnapshot} from "./market-benchmarks";
import {bundledBenchmarks} from "./market-benchmarks.seed";
import type {Team} from "./teams";
import {useTeamStore} from "./team-store";
const config={apiKey:process.env.NEXT_PUBLIC_FIREBASE_API_KEY,authDomain:process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,projectId:process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,appId:process.env.NEXT_PUBLIC_FIREBASE_APP_ID};
const configured=Object.values(config).every(Boolean);
const app=configured?(getApps().length?getApp():initializeApp(config)):null;
const auth=app?getAuth(app):null, db=app?getFirestore(app):null;
type Cloud={
 uid:string|null;
 verifiedEmail:string|null;
 mode:"local"|"cloud"|"demo";
 error:(s:string)=>void;
 toggleDemo:()=>void;
 resetDemo:()=>void;
 benchmarks:BenchmarkSnapshot;
 team:Team|null;
 teams:Team[];
 selectTeam:(id:string|null)=>void;
};
const Ctx=createContext<Cloud>({uid:null,verifiedEmail:null,mode:"local",error:()=>{},toggleDemo:()=>{},resetDemo:()=>{},benchmarks:bundledBenchmarks,team:null,teams:[],selectTeam:()=>{}});
export const useWorkspace=()=>useContext(Ctx);
export async function teamRequest<T>(input:Record<string,unknown>):Promise<T> {
 if(!app||!auth?.currentUser)throw new Error("Sign in to manage a team.");
 return (await httpsCallable<Record<string,unknown>,T>(getFunctions(app,"australia-southeast1"),"teamWorkspace")(input)).data;
}
export async function researchRequest<T>(input: Record<string, unknown>): Promise<T> {
 if (!app || !auth?.currentUser) throw new Error("Sign in to use property intelligence.");
 const call = httpsCallable<Record<string, unknown>, T>(getFunctions(app,"australia-southeast1"), "propertyIntelligence", {timeout:30000});
 return (await call(input)).data;
}
export async function evaluateResearchProperty(propertyId: string): Promise<AssessmentResult> {
 if (!app || !auth?.currentUser) throw new Error("Sign in to use Gemini assessments.");
 const evaluate = httpsCallable<{propertyId:string},AssessmentResult>(
  getFunctions(app,"australia-southeast1"),"evaluateProperty",{timeout:50_000},
 );
 return (await evaluate({propertyId})).data;
}
export async function loadMapSales(){
 if(!db||!auth?.currentUser)throw new Error("Sign in to open the map.");
 const snap=await getDoc(doc(db,"interestMaps","nsw-20261216-v1"));
 const data=snap.data();
 if(!data||typeof data.asOf!=="string")throw new Error("Missing map snapshot");
 return {sales:parseSnapshot(data.sales),asOf:data.asOf};
}
export function CloudGate({children}:{children:React.ReactNode}){
 const [user,U]=useState<User|null>(null),[ready,R]=useState(!auth),[email,E]=useState(""),[password,P]=useState(""),[register,Register]=useState(false),[err,Err]=useState("");
 const [busy,setBusy]=useState<"email"|"google"|null>(null);
 const [demo,setDemo]=useState(false);
 const [demoRevision,setDemoRevision]=useState(0);
 const [benchmarks,setBenchmarks]=useState(bundledBenchmarks);
 const [teams,setTeams]=useState<Team[]>([]);
 const [teamId,setTeam]=useState<string|null>(null);
 const uid=user?.uid??null;
 useEffect(()=>auth?onAuthStateChanged(auth,u=>{U(u);if(!u){setDemo(false);setTeam(null);setTeams([])}R(true)}):undefined,[]);
 useEffect(()=>{
  if(!db||!uid||!user?.emailVerified)return;
  return onSnapshot(collection(db,"users",uid,"teamMemberships"),{includeMetadataChanges:true},snapshot=>{
    if(snapshot.metadata.fromCache)return;
    const list=snapshot.docs.map(d=>d.data() as Team);
    setTeams(list);
  },()=>{setTeams([]);setTeam(null)});
 },[uid,user?.emailVerified]);
 useEffect(()=>{
  if(!db||!uid)return;
  return onSnapshot(doc(db,benchmarkDocument.collection,benchmarkDocument.id),snapshot=>{
   const next=snapshot.data() as BenchmarkSnapshot|undefined;
   if(next?.checkedAt&&next.results?.length)setBenchmarks(next);
  },()=>setBenchmarks(bundledBenchmarks));
 },[uid]);
 if(!ready)return <div className="authscreen"><div className="authcard">Connecting to Firebase…</div></div>;
 if(auth&&!user){
  const firebaseAuth=auth;
  async function authenticate(method:"email"|"google"){
   if(busy)return;
   setBusy(method);
   Err("");
   try{
    if(method==="google"){
     const provider=new GoogleAuthProvider();
     provider.setCustomParameters({prompt:"select_account"});
     await signInWithPopup(firebaseAuth,provider);
    }else if(register){
     await createUserWithEmailAndPassword(firebaseAuth,email,password);
    }else{
     await signInWithEmailAndPassword(firebaseAuth,email,password);
    }
   }catch(error){
    const code=error instanceof FirebaseError?error.code:"";
    if(method==="email"){
     Err("Authentication failed. Check the email, password and Firebase sign-in configuration.");
    }else if(code==="auth/popup-blocked"){
     Err("Allow pop-ups for this site to sign in with Google.");
    }else if(code==="auth/account-exists-with-different-credential"){
     Err("This email already has an account. Sign in with your existing method.");
    }else if(code!=="auth/popup-closed-by-user"){
     Err("Google sign-in failed. Please try again.");
    }
   }finally{
    setBusy(null);
   }
  }
  return <div className="authscreen">
   <form className="authcard" onSubmit={event=>{event.preventDefault();void authenticate("email")}}>
    <div className="brand">acquire<span style={{color:"#829d32"}}>.</span></div>
    <h1>{register?"Create account":"Sign in"}</h1>
    <button type="button" className="btn auth-google" disabled={busy!==null} onClick={()=>void authenticate("google")}>
     <img src="/google-g.png" alt="" width={18} height={18}/>
     {busy==="google"?"Connecting to Google…":"Continue with Google"}
    </button>
    <span className="auth-divider">or continue with email</span>
    <label>Email<input type="email" autoComplete="email" required value={email} onChange={e=>E(e.target.value)}/></label>
    <label>Password<input type="password" autoComplete={register?"new-password":"current-password"} required minLength={8} value={password} onChange={e=>P(e.target.value)}/></label>
    {err&&<p role="alert" className="negative">{err}</p>}
    <button type="submit" className="btn primary" disabled={busy!==null}>{busy==="email"?"Connecting…":register?"Create account":"Sign in"}</button>
    <button type="button" className="btn" disabled={busy!==null} onClick={()=>{Register(!register);Err("")}}>{register?"Already registered? Sign in":"Create an account"}</button>
   </form>
  </div>;
 }
 const mode=demo?"demo":auth?"cloud":"local";
 const team=mode==="cloud"?teams.find(t=>t.id===teamId)??null:null;
 function toggleDemo(){
  Err("");
  setDemo(previous=>!previous);
  window.scrollTo(0,0);
 }
 function resetDemo(){
  try{
   for(const key of Object.keys(demoWorkspace) as (keyof WorkspaceData)[]){
    localStorage.removeItem(demoStorageKey(uid,key));
   }
   Err("");
   setDemoRevision(previous=>previous+1);
   window.scrollTo(0,0);
  }catch{
   Err("Demo data could not be reset in this browser.");
  }
 }
 return <Ctx.Provider value={{uid,verifiedEmail:user?.emailVerified?user.email:null,mode,error:Err,toggleDemo,resetDemo,benchmarks,team,teams,selectTeam:setTeam}}>
  {err&&<div role="alert" style={{position:"fixed",bottom:12,right:12,zIndex:100,background:"#fff1e8",padding:14,borderRadius:8,maxWidth:400}}>{err}<button className="btn ml-2" onClick={()=>Err("")}>Dismiss</button></div>}
  <React.Fragment key={mode==="demo"?`demo:${uid}:${demoRevision}`:`${mode}:${uid}:${team?.id??"personal"}`}>{children}</React.Fragment>
 </Ctx.Provider>;
}

type BenchmarkRefreshState = {
  status: "requested" | "running" | "complete" | "failed";
  requestedAt: Timestamp | null;
  updated?: boolean;
};

export function useBenchmarkRefresh() {
  const { uid, verifiedEmail } = useWorkspace();
  const [enabled, setEnabled] = useState(false);
  const [request, setRequest] = useState<BenchmarkRefreshState | null>(null);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (!db || !verifiedEmail) return;
    return onSnapshot(doc(db, benchmarkOperators, verifiedEmail),
      result => setEnabled(result.data()?.enabled === true), () => setEnabled(false));
  }, [verifiedEmail]);

  useEffect(() => {
    if (!db || !uid || !enabled) return;
    return onSnapshot(doc(db, benchmarkRefreshRequests, uid),
      result => setRequest((result.data() as BenchmarkRefreshState | undefined) ?? null),
      () => setMessage("Refresh status is unavailable. Reload the dashboard to check again."));
  }, [uid, enabled]);

  const active = request?.status === "requested" || request?.status === "running";
  useEffect(() => {
    setExpired(false);
    if (!active || !request?.requestedAt) return;
    const delay = Math.max(0, request.requestedAt.toMillis() + 180_100 - Date.now());
    const timer = window.setTimeout(() => setExpired(true), delay);
    return () => window.clearTimeout(timer);
  }, [active, request?.requestedAt]);

  const pending = sending || (active && !expired);
  async function refresh() {
    if (!db || !uid || !verifiedEmail || !enabled || pending) return;
    setSending(true);
    setMessage("");
    try {
      await setDoc(doc(db, benchmarkRefreshRequests, uid), {
        requestId: crypto.randomUUID(), operatorEmail: verifiedEmail, requestedAt: serverTimestamp(), status: "requested",
      });
    } catch {
      setMessage("The update request could not be sent. Try again.");
    } finally {
      setSending(false);
    }
  }

  const status = request?.status === "complete"
    ? request.updated ? "New benchmarks published." : "Checked NSW. The published figures are current."
    : request?.status === "failed" ? "NSW check failed. The last verified figures are still available."
    : expired ? "The check took too long. You can try again."
    : active || sending ? "Checking the official NSW releases…" : "";
  return { enabled, pending, message: message || status, refresh };
}

export function CloudBadge(){
 const {mode,toggleDemo,team}=useWorkspace();
 return <div className="btns">
  <span className="cloudstatus">{team?team.name+" · "+team.role:mode==="demo"?"Demo workspace":mode==="cloud"?"Personal workspace":"Local development · not cloud synced"}</span>
  {mode==="demo"&&<button className="btn" onClick={toggleDemo}>Exit demo</button>}
  {mode==="cloud"&&<button className="btn" onClick={()=>auth&&signOut(auth)}>Sign out</button>}
 </div>;
}
export function useStored<K extends keyof WorkspaceData>(key:K,initial:WorkspaceData[K]):[WorkspaceData[K],React.Dispatch<React.SetStateAction<WorkspaceData[K]>>,boolean]{
 const {uid,mode,error,team}=useWorkspace();
 const [shared,saveShared,sharedReady]=useTeamStore(db,team,key,initial,error);
 const initialRef=useRef(mode==="demo"?demoWorkspace[key]:initial);
 const storageKey=mode==="demo"?demoStorageKey(uid,key):"acquire-project-"+key;
 const [v,V]=useState(initialRef.current),[ready,R]=useState(false);const dirty=useRef(false);const errRef=useRef(error);errRef.current=error;
 useEffect(()=>{if(team)return;let cancelled=false;R(false);dirty.current=false;V(initialRef.current);if(mode==="cloud"&&uid&&db){getDoc(doc(db,"users",uid,"workspace",key)).then(s=>{if(!cancelled){if(s.exists())V(s.data().value as WorkspaceData[K]);R(true)}}).catch(()=>{if(!cancelled){errRef.current("Cloud read failed. Workspace data was not loaded; changes will not be saved.");R(false)}})}else{try{const s=localStorage.getItem(storageKey);if(s)V(JSON.parse(s))}catch{}R(true)}return()=>{cancelled=true}},[key,uid,mode,storageKey,team]);
 const set:React.Dispatch<React.SetStateAction<WorkspaceData[K]>>=(value)=>{if(!ready){errRef.current("Workspace is loading. Please retry in a moment.");return}dirty.current=true;V(value)};
 useEffect(()=>{if(!ready||!dirty.current)return;dirty.current=false;if(mode==="cloud"&&uid&&db){setDoc(doc(db,"users",uid,"workspace",key),{value:v,updatedAt:Date.now()}).catch(()=>errRef.current("Cloud save failed. Changes remain in this session; please retry."))}else try{localStorage.setItem(storageKey,JSON.stringify(v))}catch{errRef.current("Local storage save failed.")}},[v,ready,mode,uid,key,storageKey]);
 return team?[shared,saveShared,sharedReady]:[v,set,ready];
}
