import { defineSecret } from "firebase-functions/params";
import { onRequest } from "firebase-functions/v2/https";
import { handleSandboxRequest } from "./sandbox.ts";

const sandboxToken = defineSecret("ACQUIRE_SANDBOX_TOKEN");

export const sandbox = onRequest({
  region: "australia-southeast1",
  invoker: "private",
  secrets: [sandboxToken],
  minInstances: 0,
  maxInstances: 1,
  timeoutSeconds: 10,
}, (request, response) => {
  const result = handleSandboxRequest({
    method: request.method,
    path: request.url,
    authorization: request.get("authorization"),
    contentType: request.get("content-type"),
    body: request.rawBody,
  }, sandboxToken.value());
  response.set(result.headers).status(result.status).json(result.body);
});
