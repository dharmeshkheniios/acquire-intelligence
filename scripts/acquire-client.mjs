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

// Use in a partner page with research JSON returned by the partner's authenticated backend.
export function renderResearch(container, record, { brand = "Acquire Property Intelligence" } = {}) {
  const doc = container.ownerDocument;
  const section = doc.createElement("section");
  const add = (parent, tag, value) => {
    const node = doc.createElement(tag);
    node.textContent = value;
    parent.append(node);
    return node;
  };
  const money = new Intl.NumberFormat("en-AU", { style:"currency",currency:"AUD",maximumFractionDigits:0 });
  add(section,"p",brand);
  add(section,"h2",record.address.address+", "+record.address.suburb+" NSW");
  const indication = record.value;
  add(section,"p",indication
    ? money.format(indication.low)+" to "+money.format(indication.high)+" · as-is screening range · "+indication.count+" close matches"
    : "Insufficient evidence for a price range");
  if (record.guide) add(section,"p","Advertised guide "+money.format(record.guide.amount)+" · "+record.guide.checkedAt);
  add(section,"h3","Reported sales");
  if (record.saleSnapshot) add(section,"p","Snapshot "+record.saleSnapshot);
  if (record.sales.length) {
    const list=add(section,"ul","");
    for (const sale of record.sales) {
      const item=add(list,"li","");
      const label=sale.address+" · "+money.format(sale.price)+" · "+sale.month;
      let source;
      try { source=new URL(sale.url); } catch { /* Unavailable source. */ }
      if (source?.protocol==="https:") {
        const anchor=add(item,"a",label);
        anchor.href=source.href;
        anchor.rel="noreferrer";
        anchor.target="_blank";
      } else add(item,"span",label);
    }
  } else add(section,"p","No nearby sales were available in this snapshot.");
  container.replaceChildren(section);
}
