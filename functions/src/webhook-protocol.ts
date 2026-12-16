import { createHmac, timingSafeEqual } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";

const excluded = new BlockList();
const ranges: [string, number][] = [
  ["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],["127.0.0.0",8],["169.254.0.0",16],["172.16.0.0",12],
  ["192.0.0.0",24],["192.0.2.0",24],["192.88.99.0",24],["192.168.0.0",16],["198.18.0.0",15],["198.51.100.0",24],
  ["203.0.113.0",24],["224.0.0.0",4],["240.0.0.0",4],
];
for (const [network, mask] of ranges) excluded.addSubnet(network,mask,"ipv4");

export function publicIpv4(value: string) {
  return isIP(value) === 4 && !excluded.check(value,"ipv4");
}

export function webhookUrl(input: unknown) {
  if (typeof input !== "string" || input.length > 500) throw new Error("Enter a public HTTPS webhook URL.");
  const url = new URL(input);
  const domain = url.hostname;
  const suffix = domain.split(".").at(-1);
  if (url.protocol !== "https:" || (url.port && url.port !== "443") || url.username || url.password || url.hash ||
    url.search || !domain.includes(".") || isIP(domain) || !suffix || !/^[a-z]{2,30}$/.test(suffix) ||
    ["internal","localhost","local","test","invalid","example","onion"].includes(suffix)) {
    throw new Error("Use a DNS hostname and HTTPS on port 443, with no credentials, query or fragment.");
  }
  return url;
}

export function proof(key: string, challenge: string) {
  return createHmac("sha256",key).update("verify."+challenge).digest("hex");
}
export function signature(key: string, time: number, body: string) {
  return "v1="+createHmac("sha256",key).update(String(time)).update(".").update(body).digest("hex");
}
export function equalSignature(left: string, right: unknown) {
  if (typeof right !== "string" || right.length !== left.length) return false;
  const received = Buffer.from(right,"utf8");
  const expected = Buffer.from(left,"utf8");
  return received.length === expected.length && timingSafeEqual(received,expected);
}

export function retryAt(attempt: number, status: number | null, now: number) {
  const retryable = status === null || status === 408 || status === 425 || status === 429 || status >= 500;
  return attempt < 5 && retryable ? now+60_000*2**(attempt-1) : null;
}

export async function contactWebhook(urlText: string, options: {method:"GET"|"POST"; headers:Record<string,string>; body?:string}) {
  const url = webhookUrl(urlText);
  const resolver = new Resolver({timeout:1800,tries:2});
  const addresses = await resolver.resolve4(url.hostname);
  if (!addresses.length || addresses.some(address=>!publicIpv4(address))) throw new Error("Webhook host is not public.");
  // The TLS request uses the DNS answer that was checked. The certificate is still checked against the hostname.
  return new Promise<{status:number; responseProof?:string}>((resolve,reject)=>{
    const req = request(url, {
      method:options.method, headers:options.headers, family:4, agent:false, maxHeaderSize:8192,
      lookup:(_host,_options,callback)=>callback(null,addresses[0],4),
    }, response=>{
      const responseProof=response.headers["x-acquire-proof"];
      resolve({status:response.statusCode??500,responseProof:typeof responseProof==="string"?responseProof:undefined});
      response.destroy();
    });
    const timer = setTimeout(()=>req.destroy(new Error("Webhook timed out")),6500);
    req.on("error",reject);
    req.on("close",()=>clearTimeout(timer));
    req.end(options.body);
  });
}
