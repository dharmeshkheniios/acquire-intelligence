import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getFirestore, Timestamp, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { canManageTeam, type Delivery, type HookEvent, type Webhook } from "../../app/lib/teams.ts";
import { contactWebhook, equalSignature, proof, retryAt, signature, webhookUrl } from "./webhook-protocol.ts";

type HookDoc = Omit<Webhook,"id"> & { key:string; lastCheck?:number };
type Event = { id:string; event:HookEvent; teamId:string; time:string; data:Record<string,string|number> };
type Job = Delivery & { payload:Event; teamId:string; nextAt?:number; claim?:string };
const maxHooks = 5;
const db = () => getFirestore();
const team = (id:string) => db().collection("teams").doc(id);
const destinations = (id:string) => team(id).collection("webhooks");
const queue = () => db().collection("teamWebhookJobs");
const history = (id:string) => team(id).collection("webhookDeliveries");
const idPart = (input:unknown) => typeof input==="string" && /^[A-Za-z0-9]{20}$/.test(input) ? input : "";
const nowDay = 86_400_000;

async function assertManager(teamId:string,uid:string, tx?:Transaction) {
  const ref=team(teamId).collection("members").doc(uid);
  const snap=tx ? await tx.get(ref) : await ref.get();
  if (!snap.exists || !canManageTeam(snap.get("role"))) throw new HttpsError("permission-denied","Webhook management requires a team owner or admin.");
}
function jobFor(hookId:string,payload:Event):Job {
  const now=Date.now();
  const id=createHash("sha256").update(payload.teamId+"."+hookId+"."+payload.id).digest("hex");
  return {id,hookId,payload,teamId:payload.teamId,event:payload.event,createdAt:now,nextAt:now,status:"queued",attempts:0,httpStatus:null};
}
function view(job:Job):Delivery {
  const {id,hookId,event,createdAt,status,attempts,httpStatus}=job;
  return {id,hookId,event,createdAt,status,attempts,httpStatus};
}
function addJob(tx:Transaction,job:Job) {
  tx.create(queue().doc(job.id),job);
  tx.create(history(job.teamId).doc(job.id),view(job));
}
const testEvent = (teamId:string):Event => ({id:randomUUID(),event:"webhook.test",teamId,time:new Date().toISOString(),data:{}});
function probeUrl(hookId:string) {
  if (process.env.FUNCTIONS_EMULATOR === "true") throw new HttpsError("failed-precondition","The hosted self-test is available on Firebase.");
  const project=process.env.GCLOUD_PROJECT??process.env.GOOGLE_CLOUD_PROJECT;
  if (!project || !/^[a-z][a-z0-9-]+$/.test(project)) throw new HttpsError("unavailable","Webhook testing is unavailable.");
  return `https://australia-southeast1-${project}.cloudfunctions.net/webhookProbe/${hookId}`;
}

export async function webhookAction(teamId:string, uid:string, args:Record<string,unknown>) {
  const hooks=destinations(teamId);
  const selected=idPart(args.hookId);
  if (args.action==="listHooks") {
    await assertManager(teamId,uid);
    const [registered,jobs]=await Promise.all([hooks.orderBy("createdAt","desc").limit(30).get(),
      history(teamId).orderBy("createdAt","desc").limit(20).get()]);
    return {hooks:registered.docs.map(d=>{
      const {url,state,createdAt,probe}=d.data() as HookDoc;
      return {id:d.id,url,state,createdAt,...(probe ? {probe:true} : {})};
    }), deliveries:jobs.docs.map(d=>d.data())};
  }
  if (args.action==="registerHook") {
    let url:string;
    try { url=webhookUrl(args.url).href; } catch (error) {
      throw new HttpsError("invalid-argument",error instanceof Error ? error.message : "Invalid webhook URL.");
    }
    const key=randomBytes(32).toString("base64url");
    const reference=hooks.doc();
    await db().runTransaction(async tx=>{
      await assertManager(teamId,uid,tx);
      const current=await tx.get(hooks.limit(30));
      if (current.size>=30 || current.docs.filter(d=>!d.get("probe")&&d.get("state")!=="disabled").length>=maxHooks) {
        throw new HttpsError("resource-exhausted","This team has reached its webhook limit.");
      }
      if (current.docs.some(d=>d.get("url")===url&&d.get("state")!=="disabled")) throw new HttpsError("already-exists","This destination is already registered.");
      tx.create(reference,{url,key,state:"pending",createdAt:Date.now()} satisfies HookDoc);
    });
    return {id:reference.id,key};
  }
  if (args.action==="selfTestHook") {
    const candidate=hooks.doc();
    return db().runTransaction(async tx=>{
      await assertManager(teamId,uid,tx);
      const replay=await tx.get(hooks.where("probe","==",true).limit(1));
      const existing=replay.docs[0];
      const ref=existing?.ref??candidate;
      const trace=db().collection("teamWebhookProbes").doc(ref.id);
      if (existing && Number(existing.get("lastCheck")??0)>Date.now()-90_000) {
        throw new HttpsError("resource-exhausted","A self-test was recently queued. Check delivery history shortly.");
      }
      if (!existing) {
        const key=randomBytes(32).toString("base64url");
        tx.create(ref,{url:probeUrl(ref.id),state:"active",probe:true,createdAt:Date.now(),key,lastCheck:Date.now()} satisfies HookDoc);
        tx.create(trace,{teamId,key});
      } else tx.update(ref,{lastCheck:Date.now(),state:"active"});
      const job=jobFor(ref.id,testEvent(teamId));
      addJob(tx,job);
      return {deliveryId:job.id};
    });
  }
  if (!selected) throw new HttpsError("invalid-argument","Select a webhook.");
  const ref=hooks.doc(selected);
  if (args.action==="verifyHook") {
    const config=await db().runTransaction(async tx=>{
      await assertManager(teamId,uid,tx);
      const current=await tx.get(ref);
      if (!current.exists || current.get("state")!=="pending") throw new HttpsError("failed-precondition","The webhook is unavailable for verification.");
      if (Number(current.get("lastCheck")??0)>Date.now()-20_000) throw new HttpsError("resource-exhausted","Wait 20 seconds between verification attempts.");
      tx.update(ref,{lastCheck:Date.now()});
      return current.data() as HookDoc;
    });
    const challenge=randomBytes(24).toString("base64url");
    const response=await contactWebhook(config.url,{method:"GET",headers:{"X-Acquire-Challenge":challenge}}).catch(()=>null);
    if (!response || response.status<200 || response.status>=300 || !equalSignature(proof(config.key,challenge),response.responseProof)) {
      throw new HttpsError("failed-precondition","Destination verification failed. Check its HTTPS response and X-Acquire-Proof header.");
    }
    await db().runTransaction(async tx=>{
      await assertManager(teamId,uid,tx);
      const current=await tx.get(ref);
      if (current.get("state")!=="pending") throw new HttpsError("failed-precondition","The webhook changed during verification.");
      tx.update(ref,{state:"active"});
    });
    return {};
  }
  if (args.action==="testHook" || args.action==="disableHook") {
    return db().runTransaction(async tx=>{
      await assertManager(teamId,uid,tx);
      const current=await tx.get(ref);
      if (!current.exists || current.get("probe")) throw new HttpsError("not-found","This destination is unavailable.");
      if (args.action==="disableHook") {
        tx.update(ref,{state:"disabled"});
        return {};
      }
      if (current.get("state")!=="active") throw new HttpsError("failed-precondition","Verify the webhook first.");
      if (Number(current.get("lastCheck")??0)>Date.now()-30_000) throw new HttpsError("resource-exhausted","Wait 30 seconds between tests.");
      tx.update(ref,{lastCheck:Date.now()});
      const job=jobFor(ref.id,testEvent(teamId));
      addJob(tx,job);
      return {deliveryId:job.id};
    });
  }
  throw new HttpsError("invalid-argument","Choose an available team operation.");
}

export async function enqueueWorkspaceEvent(teamId:string, module:string, id:string, time:string, version:number) {
  const hooks=await destinations(teamId).where("state","==","active").limit(maxHooks+1).get();
  await Promise.all(hooks.docs.filter(ref=>!ref.get("probe")).map(async ref=>{
    const job=jobFor(ref.id,{id,event:"workspace.updated",teamId,time,data:{module,version}});
    await db().runTransaction(async tx=>{
      if (!(await tx.get(queue().doc(job.id))).exists) addJob(tx,job);
    });
  }));
}

export async function deliverBatch() {
  const ready=await queue().where("nextAt","<=",Date.now()).orderBy("nextAt").limit(32).get();
  for (let i=0;i<ready.docs.length;i+=8) {
    await Promise.allSettled(ready.docs.slice(i,i+8).map(doc=>deliver(doc.ref)));
  }
  const expired=await queue().where("expiresAt","<",Timestamp.now()).limit(30).get();
  if (!expired.empty) {
    const batch=db().batch();
    for (const item of expired.docs) {
      batch.delete(history(item.get("teamId")).doc(item.id));
      batch.delete(item.ref);
    }
    await batch.commit();
  }
}

async function deliver(ref:DocumentReference) {
  const lease=randomUUID();
  const claimed=await db().runTransaction(async tx=>{
    const job=(await tx.get(ref)).data() as Job|undefined;
    if (!job?.nextAt || job.nextAt>Date.now()) return null;
    const hook=(await tx.get(destinations(job.teamId).doc(job.hookId))).data() as HookDoc|undefined;
    if (hook?.state!=="active" || job.attempts>=5) {
      finish(tx,ref,{...job,status:hook?.state!=="active"?"cancelled":"failed"});
      return null;
    }
    const next={...job,attempts:job.attempts+1,status:"retrying" as const};
    tx.update(ref,{attempts:next.attempts,claim:lease,nextAt:Date.now()+70_000,status:next.status});
    tx.update(history(job.teamId).doc(job.id),view(next));
    return {job:next,hook};
  });
  if (!claimed) return;
  const {job,hook}=claimed;
  const body=JSON.stringify(job.payload);
  const time=Math.floor(Date.now()/1000);
  const result=await contactWebhook(hook.url,{method:"POST",body,headers:{
    "Content-Type":"application/json","Content-Length":String(Buffer.byteLength(body)),
    "X-Acquire-Event":job.payload.event,"X-Acquire-Event-Id":job.payload.id,"X-Acquire-Timestamp":String(time),
    "X-Acquire-Signature":signature(hook.key,time,body),
  }}).catch(()=>null);
  const status=result?.status??null;
  await db().runTransaction(async tx=>{
    if ((await tx.get(ref)).get("claim")!==lease) return;
    const result={...job,httpStatus:status};
    if (status!==null && status>=200 && status<300) {
      finish(tx,ref,{...result,status:"delivered"});
    } else {
      const retry=retryAt(job.attempts,status,Date.now());
      if (retry===null) finish(tx,ref,{...result,status:"failed"});
      else {
        tx.update(ref,{...view(result),nextAt:retry});
        tx.update(history(job.teamId).doc(job.id),view(result));
      }
    }
  });
}

function finish(tx:Transaction,ref:DocumentReference,job:Job) {
  tx.set(ref,{...view(job),teamId:job.teamId,expiresAt:Timestamp.fromMillis(Date.now()+14*nowDay)});
  tx.update(history(job.teamId).doc(job.id),view(job));
}

export async function receiveProbe(id:string, eventId:string, timestamp:number, supplied:unknown, body:string) {
  if (!idPart(id) || !/^[0-9a-f-]{36}$/i.test(eventId) || !Number.isFinite(timestamp) ||
    Math.abs(Date.now()/1000-timestamp)>300 || body.length>900) return 401;
  const probe=await db().collection("teamWebhookProbes").doc(id).get();
  if (!probe.exists || !equalSignature(signature(probe.get("key"),timestamp,body),supplied)) return 401;
  let payload:Event;
  try { payload=JSON.parse(body); } catch { return 400; }
  if (payload.event!=="webhook.test" || payload.teamId!==probe.get("teamId") || payload.id!==eventId) return 400;
  // Fail the first attempt deliberately so a real HTTPS retry can be verified.
  return db().runTransaction(async tx=>{
    const trace=probe.ref.collection("checks").doc(eventId);
    if ((await tx.get(trace)).exists) return 204;
    tx.create(trace,{observedAt:Date.now()});
    return 503;
  });
}
