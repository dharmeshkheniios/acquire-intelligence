"use client";
import React,{createContext,useContext,useEffect,useRef,useState} from "react";
import {initializeApp,getApps,getApp} from "firebase/app";
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut,User} from "firebase/auth";
import {getFirestore,doc,getDoc,setDoc} from "firebase/firestore";
const config={apiKey:process.env.NEXT_PUBLIC_FIREBASE_API_KEY,authDomain:process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,projectId:process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,appId:process.env.NEXT_PUBLIC_FIREBASE_APP_ID};
const configured=Object.values(config).every(Boolean);
const app=configured?(getApps().length?getApp():initializeApp(config)):null;
const auth=app?getAuth(app):null, db=app?getFirestore(app):null;
type Cloud={uid:string|null;mode:"local"|"cloud";error:(s:string)=>void};
const Ctx=createContext<Cloud>({uid:null,mode:"local",error:()=>{}});
export function CloudGate({children}:{children:React.ReactNode}){
 const [user,U]=useState<User|null>(null),[ready,R]=useState(!auth),[email,E]=useState(""),[password,P]=useState(""),[register,Register]=useState(false),[err,Err]=useState(""),[busy,B]=useState(false);
 useEffect(()=>auth?onAuthStateChanged(auth,u=>{U(u);R(true)}):undefined,[]);
 if(!ready)return <div className="authscreen"><div className="authcard">Connecting to Firebase…</div></div>;
 if(auth&&!user)return <div className="authscreen"><form className="authcard" onSubmit={async e=>{e.preventDefault();B(true);Err("");try{await (register?createUserWithEmailAndPassword(auth,email,password):signInWithEmailAndPassword(auth,email,password))}catch{Err("Authentication failed. Check the email, password and Firebase sign-in configuration.")}finally{B(false)}}}><div className="brand">acquire<span style={{color:"#829d32"}}>.</span></div><h1>{register?"Create account":"Sign in"}</h1><p className="muted">Secure access to your private investment workspace.</p><label>Email<input type="email" required value={email} onChange={e=>E(e.target.value)}/></label><label>Password<input type="password" required minLength={8} value={password} onChange={e=>P(e.target.value)}/></label>{err&&<p role="alert" className="negative">{err}</p>}<button className="btn primary" disabled={busy}>{busy?"Connecting…":register?"Create account":"Sign in"}</button><button type="button" className="btn" onClick={()=>{Register(!register);Err("")}}>{register?"Already registered? Sign in":"Create an account"}</button></form></div>;
 return <Ctx.Provider value={{uid:user?.uid??null,mode:auth?"cloud":"local",error:Err}}>{err&&<div role="alert" style={{position:"fixed",bottom:12,right:12,zIndex:100,background:"#fff1e8",padding:14,borderRadius:8,maxWidth:400}}>{err}<button className="btn ml-2" onClick={()=>Err("")}>Dismiss</button></div>}{children}</Ctx.Provider>
}
export function CloudBadge(){const c=useContext(Ctx);return <div className="btns"><span className="cloudstatus">{c.mode==="cloud"?"Firebase workspace":"Local development · not cloud synced"}</span>{c.mode==="cloud"&&<button className="btn" onClick={()=>auth&&signOut(auth)}>Sign out</button>}</div>}
export function useStored<T,>(key:string,initial:T):[T,React.Dispatch<React.SetStateAction<T>>]{
 const {uid,mode,error}=useContext(Ctx);const [v,V]=useState<T>(initial),[ready,R]=useState(false);const dirty=useRef(false);const initialRef=useRef(initial);const errRef=useRef(error);errRef.current=error;
 useEffect(()=>{let cancelled=false;R(false);dirty.current=false;V(initialRef.current);if(mode==="cloud"&&uid&&db){getDoc(doc(db,"users",uid,"workspace",key)).then(s=>{if(!cancelled){if(s.exists())V(s.data().value as T);R(true)}}).catch(()=>{if(!cancelled){errRef.current("Cloud read failed. Workspace data was not loaded; changes will not be saved.");R(false)}})}else{try{const s=localStorage.getItem("acquire-project-"+key);if(s)V(JSON.parse(s))}catch{}R(true)}return()=>{cancelled=true}},[key,uid,mode]);
 const set:React.Dispatch<React.SetStateAction<T>>=(value)=>{if(!ready){errRef.current("Workspace is loading. Please retry in a moment.");return}dirty.current=true;V(value)};
 useEffect(()=>{if(!ready||!dirty.current)return;dirty.current=false;if(mode==="cloud"&&uid&&db){setDoc(doc(db,"users",uid,"workspace",key),{value:v,updatedAt:Date.now()}).catch(()=>errRef.current("Cloud save failed. Changes remain in this session; please retry."))}else try{localStorage.setItem("acquire-project-"+key,JSON.stringify(v))}catch{errRef.current("Local storage save failed.")}},[v,ready,mode,uid,key]);
 return [v,set];
}
