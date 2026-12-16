import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { defineSecret } from "firebase-functions/params";
import { onRequest } from "firebase-functions/v2/https";
import { benchmarkDocument, type BenchmarkSnapshot } from "../../app/lib/market-benchmarks.ts";
import { bundledBenchmarks } from "../../app/lib/market-benchmarks.seed.ts";
import { fetchNswBenchmarks } from "./nsw-benchmarks.ts";
import { handleSandboxRequest } from "./sandbox.ts";

initializeApp();
const sandboxToken = defineSecret("ACQUIRE_SANDBOX_TOKEN");
const benchmarkRef = () => getFirestore().collection(benchmarkDocument.collection).doc(benchmarkDocument.id);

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

export const sandbox = onRequest({
  region: "australia-southeast1",
  invoker: "private",
  secrets: [sandboxToken],
  minInstances: 0,
  maxInstances: 1,
  timeoutSeconds: 20,
}, async (request, response) => {
  const result = await handleSandboxRequest({
    method: request.method,
    path: request.url,
    authorization: request.get("authorization"),
    contentType: request.get("content-type"),
    body: request.rawBody,
  }, sandboxToken.value(), readBenchmarks);
  response.set(result.headers).status(result.status).json(result.body);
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
  const snapshot = await fetchNswBenchmarks();
  const reference = benchmarkRef();
  const [incoming] = snapshot.results;
  const updated = await getFirestore().runTransaction(async transaction => {
    const previous = (await transaction.get(reference)).data() as BenchmarkSnapshot | undefined;
    const current = previous?.results[0];
    if (current && (
      current.sale.referencePeriod > incoming.sale.referencePeriod ||
      current.rent.referencePeriod > incoming.rent.referencePeriod ||
      (previous?.checkedAt && previous.checkedAt > snapshot.checkedAt)
    )) return false;
    transaction.set(reference, snapshot);
    return true;
  });
  logger.info(updated ? "Published NSW postcode benchmark snapshot" : "Kept a newer NSW postcode benchmark snapshot", {
    sales: incoming.sale.referencePeriod, rent: incoming.rent.referencePeriod, checkedAt: snapshot.checkedAt,
  });
  response.status(200).json({ updated, checkedAt: snapshot.checkedAt });
});
