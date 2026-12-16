import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, getDocFromServer, setDoc, serverTimestamp, terminate } from "firebase/firestore";

const { GCLOUD_PROJECT: project, FIRESTORE_EMULATOR_HOST: storeHost, FIREBASE_AUTH_EMULATOR_HOST: authHost }=process.env;
assert.equal(project,"demo-acquire-teams","Use the isolated test project.");
assert.ok(storeHost && authHost,"Run using Firebase emulators:exec.");
const require=createRequire(new URL("../functions/package.json",import.meta.url));
const serverApp=require("firebase-admin/app").initializeApp({projectId:project});
const database=require("firebase-admin/firestore").getFirestore();
const serverAuth=require("firebase-admin/auth").getAuth();
const {manageTeam}=require("../functions/lib/functions/src/team.js");
const {enqueueWorkspaceEvent,receiveProbe}=require("../functions/lib/functions/src/webhooks.js");
const {signature:serverSignature}=require("../functions/lib/functions/src/webhook-protocol.js");
const [host,port]=storeHost.split(":");
const accounts=[];
const password="emulator-test-only-027";

async function tester(name, verified=true){
  const email=name+"@example.org";
  const user=await serverAuth.createUser({email,password,emailVerified:verified});
  const app=initializeApp({projectId:project,apiKey:"emulator",authDomain:project+".firebaseapp.com"},name);
  const db=getFirestore(app);
  connectFirestoreEmulator(db,host,Number(port));
  const auth=getAuth(app);
  connectAuthEmulator(auth,"http://"+authHost,{disableWarnings:true});
  await signInWithEmailAndPassword(auth,email,password);
  const actor={uid:user.uid,email,db,app,team:args=>manageTeam(user.uid,email,args)};
  accounts.push(actor);
  return actor;
}

try {
  const [owner,editor,viewer,outsider,unverified]=await Promise.all([
    tester("owner"),tester("editor"),tester("viewer"),tester("outsider"),tester("unverified",false),
  ]);
  const {id}=await owner.team({action:"create",name:"Emulated acquisition team"});
  const {code: editorCode}=await owner.team({action:"invite",teamId:id,email:editor.email,role:"editor"});
  await assert.rejects(outsider.team({action:"accept",code:editorCode}),{code:"failed-precondition"});
  await editor.team({action:"accept",code:editorCode});
  await assert.rejects(editor.team({action:"accept",code:editorCode}),{code:"failed-precondition"});
  const {code: viewerCode}=await owner.team({action:"invite",teamId:id,email:viewer.email,role:"viewer"});
  await viewer.team({action:"accept",code:viewerCode});
  const pointer=actor=>doc(actor.db,"teams",id,"workspace","activities");
  const write=(actor,version,value=[])=>setDoc(pointer(actor),{version,value,updatedAt:serverTimestamp()});
  await write(owner,1);
  assert.equal((await getDocFromServer(pointer(viewer))).get("version"),1);
  await assert.rejects(write(viewer,2),{code:"permission-denied"});
  await assert.rejects(getDocFromServer(pointer(outsider)),{code:"permission-denied"});
  await database.collection("teams").doc(id).collection("members").doc(unverified.uid).set({uid:unverified.uid,email:unverified.email,role:"editor"});
  await assert.rejects(getDocFromServer(pointer(unverified)),{code:"permission-denied"});
  await write(editor,2,[{title:"Inspect kitchen"}]);
  await assert.rejects(write(owner,2),{code:"permission-denied"});
  assert.equal((await getDocFromServer(pointer(owner))).get("value")[0].title,"Inspect kitchen");
  await assert.rejects(editor.team({action:"invite",teamId:id,email:outsider.email,role:"admin"}),{code:"permission-denied"});
  await assert.rejects(setDoc(doc(editor.db,"teams",id,"members",editor.uid),{role:"owner"}),{code:"permission-denied"});
  await assert.rejects(getDocFromServer(doc(editor.db,"users",owner.uid,"teamMemberships",id)),{code:"permission-denied"});

  await owner.team({action:"setRole",teamId:id,uid:editor.uid,role:"admin"});
  await assert.rejects(editor.team({action:"invite",teamId:id,email:outsider.email,role:"admin"}),{code:"permission-denied"});
  await assert.rejects(editor.team({action:"removeMember",teamId:id,uid:owner.uid}),{code:"permission-denied"});
  const {code: revoked}=await editor.team({action:"invite",teamId:id,email:outsider.email,role:"viewer"});
  const pending=(await owner.team({action:"details",teamId:id})).invites.find(i=>i.email===outsider.email);
  await owner.team({action:"revokeInvite",teamId:id,id:pending.id});
  await assert.rejects(outsider.team({action:"accept",code:revoked}),{code:"failed-precondition"});

  const hook=await owner.team({action:"registerHook",teamId:id,url:"https://hooks.acquire.example.com/events"});
  const ref=database.collection("teams").doc(id).collection("webhooks").doc(hook.id);
  let list=await owner.team({action:"details",teamId:id});
  assert.equal(list.hooks[0].state,"pending");
  assert.equal(JSON.stringify(list).includes(hook.key),false);
  await assert.rejects(getDocFromServer(doc(owner.db,"teams",id,"webhooks",hook.id)),{code:"permission-denied"});
  await assert.rejects(viewer.team({action:"testHook",teamId:id,hookId:hook.id}),{code:"permission-denied"});
  await assert.rejects(owner.team({action:"testHook",teamId:id,hookId:hook.id}),{code:"failed-precondition"});
  // Seed an already-verified test destination. The transport is verified separately against the hosted receiver.
  await ref.update({state:"active"});
  const time=new Date().toISOString();
  await enqueueWorkspaceEvent(id,"activities","example-event-1",time,2);
  await enqueueWorkspaceEvent(id,"activities","example-event-1",time,2);
  list=await owner.team({action:"details",teamId:id});
  assert.equal(list.deliveries.length,1);
  const stored=(await database.collection("teamWebhookJobs").doc(list.deliveries[0].id).get()).data();
  assert.deepEqual(stored.payload.data,{module:"activities",version:2});
  assert.equal(JSON.stringify(stored).includes("Inspect kitchen"),false);
  await owner.team({action:"disableHook",teamId:id,hookId:hook.id});
  await enqueueWorkspaceEvent(id,"activities","example-event-2",time,3);
  assert.equal((await owner.team({action:"details",teamId:id})).deliveries.length,1);

  const eventId="00000000-0000-4000-8000-000000000001";
  const raw=JSON.stringify({event:"webhook.test",teamId:id,id:eventId});
  const stamp=Math.floor(Date.now()/1000);
  await database.collection("teamWebhookProbes").doc(hook.id).set({key:hook.key,teamId:id});
  assert.equal(await receiveProbe(hook.id,eventId,stamp,"bad",raw),401);
  assert.equal(await receiveProbe(hook.id,eventId,stamp,serverSignature(hook.key,stamp,raw),raw),503);
  assert.equal(await receiveProbe(hook.id,eventId,stamp,serverSignature(hook.key,stamp,raw),raw),204);

  await owner.team({action:"removeMember",teamId:id,uid:editor.uid});
  await assert.rejects(getDocFromServer(pointer(editor)),{code:"permission-denied"});
  await assert.rejects(write(editor,3),{code:"permission-denied"});
  assert.equal((await getDocFromServer(doc(editor.db,"users",editor.uid,"teamMemberships",id))).exists(),false);
  console.log("Team emulator passed: verified roles, invitations, revision conflicts, revocation, secret isolation and webhook deduplication.");
} finally {
  await Promise.all(accounts.map(async actor=>{await terminate(actor.db);await deleteApp(actor.app)}));
  await database.terminate();
  await require("firebase-admin/app").deleteApp(serverApp);
}
