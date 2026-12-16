import assert from "node:assert/strict";
import {test} from "node:test";
import {canEdit,canManageMember,normalizeEmail} from "../app/lib/teams.ts";
import {publicIpv4,webhookUrl,proof,signature,equalSignature,retryAt} from "../functions/src/webhook-protocol.ts";
import {respondToChallenge,verifyAcquireEvent} from "../scripts/acquire-webhook.mjs";

test("team roles restrict delegation, preserve the owner, and permit read-only viewers",()=>{
  assert.equal(canManageMember("admin","admin"),false);
  assert.equal(canManageMember("admin","editor"),true);
  assert.equal(canManageMember("owner","owner"),false);
  assert.equal(canManageMember("owner","admin"),true);
  assert.equal(canEdit("viewer"),false);
  assert.equal(canEdit("editor"),true);
  assert.equal(normalizeEmail(" USER@Example.org "), "user@example.org");
});

test("webhook destination checks only accept public HTTPS with standard routing",()=>{
  assert.equal(webhookUrl("https://hooks.acquire.example.com/events").pathname,"/events");
  assert.throws(()=>webhookUrl("http://hooks.acquire.example.com/events"));
  assert.throws(()=>webhookUrl("https://hooks.acquire.example.com:8443/events"));
  assert.throws(()=>webhookUrl("https://hooks.acquire.example.com/events?secret=example"));
  assert.equal(publicIpv4("8.8.8.8"),true);
  for(const address of ["0.1.1.1","127.0.0.1","10.0.0.1","169.254.0.1","172.17.0.1","192.168.0.1","::1"]) {
    assert.equal(publicIpv4(address),false);
  }
});

test("webhook signatures preserve raw bytes, verify receiver ownership and reject stale requests",()=>{
  const key="test-secret";
  const challenge="a".repeat(32);
  assert.ok(equalSignature(proof(key,challenge),respondToChallenge(key,challenge)));
  const now=1_800_000_000;
  const body=JSON.stringify({id:"event-123",event:"webhook.test",teamId:"team-1",data:{}});
  const headers={"x-acquire-event":"webhook.test","x-acquire-event-id":"event-123",
    "x-acquire-timestamp":String(now),"x-acquire-signature":signature(key,now,body)};
  assert.equal(verifyAcquireEvent(key,body,headers,now).id,"event-123");
  assert.throws(()=>verifyAcquireEvent(key,body+" ",headers,now));
  assert.throws(()=>verifyAcquireEvent(key,body,headers,now+301));
  assert.throws(()=>verifyAcquireEvent(key,body,{...headers,"x-acquire-event-id":"different"},now));
});

test("webhook retry schedule is bounded and skips terminal responses",()=>{
  const now=500;
  assert.equal(retryAt(1,503,now),now+60_000);
  assert.equal(retryAt(2,429,now),now+120_000);
  assert.equal(retryAt(3,null,now),now+240_000);
  for(const status of [204,302,401,404,422,503]) assert.equal(retryAt(5,status,now),null);
  assert.equal(retryAt(1,404,now),null);
});
