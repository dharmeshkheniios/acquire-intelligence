import { initializeApp } from "firebase-admin/app";
import { getFirestore, type DocumentReference } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { defineSecret } from "firebase-functions/params";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { benchmarkDocument, benchmarkOperators, benchmarkRefreshRequests, type BenchmarkSnapshot } from "../../app/lib/market-benchmarks.ts";
import { bundledBenchmarks } from "../../app/lib/market-benchmarks.seed.ts";
import { fetchNswBenchmarks } from "./nsw-benchmarks.ts";
import { nextBenchmarkPublication } from "./benchmark-publication.ts";
import { handleSandboxRequest } from "./sandbox.ts";
import { initialProperties, type Property } from "../../app/data.ts";
import { assessResearchProperty } from "./property-assessment.ts";
import { executeIntelligence, IntelligenceError } from "./intelligence-api.ts";
import { normalizeEmail } from "../../app/lib/teams.ts";
import { manageTeam } from "./team.ts";
import { deliverBatch, enqueueWorkspaceEvent, receiveProbe } from "./webhooks.ts";

initializeApp();
const sandboxToken = defineSecret("ACQUIRE_SANDBOX_TOKEN");
const benchmarkRef = () => getFirestore().collection(benchmarkDocument.collection).doc(benchmarkDocument.id);

export const teamWorkspace = onCall({
  region:"australia-southeast1", maxInstances:3, timeoutSeconds:35,
}, async request=>{
  const email=normalizeEmail(request.auth?.token.email);
  if (!request.auth || !email || request.auth.token.email_verified!==true) {
    throw new HttpsError("unauthenticated","Use a verified Firebase email to access teams.");
  }
  if (!request.data || typeof request.data!=="object" || Array.isArray(request.data)) {
    throw new HttpsError("invalid-argument","Choose a team operation.");
  }
  return manageTeam(request.auth.uid,email,request.data);
});

export const queueTeamWorkspaceWebhook = onDocumentWritten({
  document:"teams/{teamId}/workspace/{module}", region:"australia-southeast1", retry:true, maxInstances:3,
}, async event=>{
  const version=event.data?.after.get("version");
  if (!Number.isInteger(version)) return;
  await enqueueWorkspaceEvent(event.params.teamId,event.params.module,event.id,event.time,version);
});

export const deliverTeamWebhooks = onSchedule({
  schedule:"every 1 minutes", region:"australia-southeast1", timeZone:"Australia/Sydney",
  maxInstances:1, timeoutSeconds:55,
}, async ()=>deliverBatch());

export const webhookProbe = onRequest({
  region:"australia-southeast1", maxInstances:1, timeoutSeconds:10,
}, async (request,response)=>{
  if (request.method!=="POST" || !request.rawBody || request.rawBody.length>900) {
    response.status(400).end(); return;
  }
  const status=await receiveProbe(request.path.replace(/^\//,""),request.get("X-Acquire-Event-Id")??"",
    Number(request.get("X-Acquire-Timestamp")),request.get("X-Acquire-Signature"),request.rawBody.toString("utf8"));
  response.set("Cache-Control","no-store").status(status).end();
});

async function readBenchmarks(): Promise<BenchmarkSnapshot> {
  if (process.env.FUNCTIONS_EMULATOR === "true" && !process.env.FIRESTORE_EMULATOR_HOST) {
    return bundledBenchmarks;
  }
  try {
    const data = (await benchmarkRef().get()).data() as BenchmarkSnapshot | undefined;
    if (data?.checkedAt && data.results.length) return data;
  } catch (error) {
    logger.warn("Could not read the NSW benchmark snapshot", { error });
  }
  return bundledBenchmarks;
}

async function assessProperty(property: Property) {
  try {
    return await assessResearchProperty(property, await readBenchmarks());
  } catch {
    logger.error("Could not access the property assessment cache", { propertyId: property.id });
    return { status: "unavailable" } as const;
  }
}

export const evaluateProperty = onCall({
  region: "australia-southeast1",
  maxInstances: 2,
  timeoutSeconds: 45,
}, async request => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to use Gemini assessments.");
  if (request.auth.token.email_verified !== true) {
    throw new HttpsError("permission-denied", "Use a verified sign-in to run a Gemini assessment.");
  }
  const id = request.data?.propertyId;
  const property = typeof id === "string" && initialProperties.find(item => item.id === id);
  if (!property) throw new HttpsError("not-found", "Gemini assessments cover researched listings.");
  return assessProperty(property);
});

export const sandbox = onRequest({
  region: "australia-southeast1",
  invoker: "private",
  secrets: [sandboxToken],
  minInstances: 0,
  maxInstances: 1,
  timeoutSeconds: 45,
}, async (request, response) => {
  const result = await handleSandboxRequest({
    method: request.method,
    path: request.url,
    authorization: request.get("authorization"),
    contentType: request.get("content-type"),
    body: request.rawBody,
  }, sandboxToken.value(), readBenchmarks, assessProperty, executeIntelligence);
  response.set(result.headers).status(result.status).json(result.body);
});

export const propertyIntelligence = onCall({
  region: "australia-southeast1", maxInstances: 3, timeoutSeconds: 35,
}, async request => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to use property intelligence.");
  if (request.auth.token.email_verified !== true) throw new HttpsError("permission-denied", "Use a verified sign-in.");
  const input = request.data;
  if (!input || typeof input !== "object" || Array.isArray(input) ||
    !["address", "property", "planning", "discover"].includes(input.action)) {
    throw new HttpsError("invalid-argument", "Choose an available research operation.");
  }
  if (input.action === "address" || input.action === "planning") {
    const doc = getFirestore().collection("researchLimits").doc(request.auth.uid);
    await getFirestore().runTransaction(async transaction => {
      const now = Date.now();
      const current = (await transaction.get(doc)).data();
      const active = typeof current?.start === "number" && current.start > now - 60_000;
      const start = active ? current.start : now;
      const count = active ? Math.max(0, Number(current?.count) || 0) : 0;
      if (count >= 20) throw new HttpsError("resource-exhausted", "Wait a minute before making more research requests.");
      transaction.set(doc, { start, count: count + 1 });
    });
  }
  try {
    return await executeIntelligence(input);
  } catch (error) {
    if (error instanceof IntelligenceError) {
      throw new HttpsError(error.status === 404 ? "not-found" : "invalid-argument", error.message);
    }
    logger.warn("Property intelligence source unavailable", { action: input.action });
    throw new HttpsError("unavailable", "The research source could not be reached. Try again.");
  }
});

export const refreshNswBenchmarksOnRequest = onRequest({
  region: "australia-southeast1",
  invoker: "private",
  concurrency: 1,
  maxInstances: 1,
  memory: "512MiB",
  timeoutSeconds: 90,
}, async (request, response) => {
  response.set("Cache-Control", "no-store");
  if (request.method !== "POST") {
    response.set("Allow", "POST").status(405).json({ error: "Use POST to request a benchmark update." });
    return;
  }
  response.status(200).json(await publishLatestBenchmarks());
});

async function publishLatestBenchmarks() {
  const snapshot = await fetchNswBenchmarks();
  const reference = benchmarkRef();
  const result = await getFirestore().runTransaction(async transaction => {
    const previous = (await transaction.get(reference)).data() as BenchmarkSnapshot | undefined;
    const publication = nextBenchmarkPublication(previous, snapshot);
    if (!publication) return { updated: false, checkedAt: previous?.checkedAt };
    transaction.set(reference, publication.snapshot);
    return { updated: publication.updated, checkedAt: publication.snapshot.checkedAt };
  });
  logger.info("Manual NSW postcode benchmark check completed", result);
  return result;
}

async function finishRefresh(
  reference: DocumentReference, requestId: string, fields: { status: "complete" | "failed"; updated?: boolean },
) {
  await getFirestore().runTransaction(async transaction => {
    const current = await transaction.get(reference);
    if (current.get("requestId") === requestId && current.get("status") === "running") {
      transaction.update(reference, fields);
    }
  });
}

export const processNswBenchmarkRefresh = onDocumentWritten({
  document: benchmarkRefreshRequests + "/{uid}",
  region: "australia-southeast1",
  maxInstances: 1,
  concurrency: 1,
  memory: "512MiB",
  timeoutSeconds: 90,
  retry: false,
}, async event => {
  const requested = event.data?.after;
  if (!requested?.exists || requested.get("status") !== "requested") return;
  const requestId = requested.get("requestId");
  const email = requested.get("operatorEmail");
  if (typeof requestId !== "string" || typeof email !== "string") return;

  const db = getFirestore();
  const permission = db.collection(benchmarkOperators).doc(email);
  const claimed = await db.runTransaction(async transaction => {
    const current = await transaction.get(requested.ref);
    if (current.get("requestId") !== requestId || current.get("status") !== "requested") return false;
    const operator = await transaction.get(permission);
    if (operator.get("enabled") !== true) {
      transaction.update(requested.ref, { status: "failed" });
      return false;
    }
    transaction.update(requested.ref, { status: "running" });
    return true;
  });
  if (!claimed) return;

  try {
    const { updated } = await publishLatestBenchmarks();
    await finishRefresh(requested.ref, requestId, { status: "complete", updated });
  } catch (error) {
    logger.error("Manual NSW benchmark request failed", { error });
    await finishRefresh(requested.ref, requestId, { status: "failed" });
  }
});
