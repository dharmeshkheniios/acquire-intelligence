"use client";
import React,{createContext,useContext,useEffect,useRef,useState} from "react";
import {FirebaseError,initializeApp,getApps,getApp} from "firebase/app";
import {getAuth,GoogleAuthProvider,onAuthStateChanged,signInWithEmailAndPassword,signInWithPopup,createUserWithEmailAndPassword,signOut,User} from "firebase/auth";
import {getFirestore,doc,getDoc,setDoc} from "firebase/firestore";
const config={apiKey:process.env.NEXT_PUBLIC_FIREBASE_API_KEY,authDomain:process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,projectId:process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,appId:process.env.NEXT_PUBLIC_FIREBASE_APP_ID};
const configured=Object.values(config).every(Boolean);
const app=configured?(getApps().length?getApp():initializeApp(config)):null;
const auth=app?getAuth(app):null, db=app?getFirestore(app):null;
type Cloud={uid:string|null;mode:"local"|"cloud";error:(s:string)=>void};
const Ctx=createContext<Cloud>({uid:null,mode:"local",error:()=>{}});
export function CloudGate({children}:{children:React.ReactNode}){
 const [user,U]=useState<User|null>(null),[ready,R]=useState(!auth),[email,E]=useState(""),[password,P]=useState(""),[register,Register]=useState(false),[err,Err]=useState("");
 const [busy,setBusy]=useState<"email"|"google"|null>(null);
 useEffect(()=>auth?onAuthStateChanged(auth,u=>{U(u);R(true)}):undefined,[]);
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
