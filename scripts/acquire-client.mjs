export class AcquireClient {
  constructor({ baseUrl, token, identityToken, fetchImpl = globalThis.fetch }) {
    this.baseUrl = new URL(baseUrl.endsWith("/") ? baseUrl : baseUrl+"/");
    if (this.baseUrl.protocol !== "https:") throw new Error("Acquire requires HTTPS.");
    this.token = token;
    this.identityToken = identityToken;
    this.fetchImpl = fetchImpl;
  }

  async request(path, { query = {}, input } = {}) {
    const url = new URL(path, this.baseUrl);
    if (url.origin !== this.baseUrl.origin || !url.pathname.startsWith(this.baseUrl.pathname)) {
      throw new Error("Path is outside the private API.");
    }
    for (const [key,value] of Object.entries(query)) if (value !== undefined) url.searchParams.set(key,String(value));
    const headers = { Authorization: "Bearer "+this.token, Accept: "application/json" };
    if (this.identityToken) headers["X-Serverless-Authorization"]="Bearer "+await this.identityToken();
    if (input) headers["Content-Type"]="application/json";
    const response = await this.fetchImpl(url,{headers,method:input?"POST":"GET",body:input&&JSON.stringify(input),
      redirect:"error",signal:AbortSignal.timeout(40_000)});
    if (!response.ok) {
      const payload = await response.json().catch(()=>null);
      const error = new Error(payload?.error?.message ?? "Acquire returned HTTP "+response.status);
      error.status = response.status;
      error.code = payload?.error?.code;
      throw error;
    }
    return (await response.json()).data;
  }
  search(q) { return this.request("v2/addresses/search",{query:{q}}); }
  property(id) { return this.request("v2/properties/"+encodeURIComponent(id)); }
  planning(id) { return this.request("v2/properties/"+encodeURIComponent(id)+"/planning"); }
  opportunities(filters = {}) { return this.request("v2/opportunities",{query:filters}); }
  stress(inputs) { return this.request("v2/feasibility/stress",{input:{inputs}}); }
  development(inputs) { return this.request("v2/feasibility/development",{input:{inputs}}); }
  assess(id) { return this.request("v1/properties/"+encodeURIComponent(id)+"/assessment",{input:{}}); }
}
