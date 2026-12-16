import { createHmac, timingSafeEqual } from "node:crypto";

function sign(secret, body) {
  return createHmac("sha256",secret).update(body).digest("hex");
}

export function respondToChallenge(secret, challenge) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(challenge ?? "")) throw new Error("Invalid Acquire challenge");
  return sign(secret,"verify."+challenge);
}

export function verifyAcquireEvent(secret, rawBody, headers, now=Math.floor(Date.now()/1000)) {
  const stamp=headers["x-acquire-timestamp"];
  const value=headers["x-acquire-signature"];
  if (typeof stamp!=="string" || !/^\d{10}$/.test(stamp) || Math.abs(now-Number(stamp))>300 ||
    typeof value!=="string" || !/^v1=[a-f0-9]{64}$/.test(value)) throw new Error("Invalid Acquire signature");
  const message=Buffer.concat([Buffer.from(stamp+"."),Buffer.from(rawBody)]);
  const expected=Buffer.from("v1="+sign(secret,message));
  if (!timingSafeEqual(expected,Buffer.from(value))) throw new Error("Invalid Acquire signature");
  const event=JSON.parse(Buffer.from(rawBody).toString("utf8"));
  if (!event || event.id!==headers["x-acquire-event-id"] || event.event!==headers["x-acquire-event"] ||
    !["workspace.updated","webhook.test"].includes(event.event) || typeof event.teamId!=="string" || !event.id) {
    throw new Error("Invalid Acquire event");
  }
  return event;
}
