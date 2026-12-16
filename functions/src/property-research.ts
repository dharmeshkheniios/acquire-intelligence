import { getFirestore } from "firebase-admin/firestore";
import { initialProperties } from "../../app/data.ts";
import { distance, locate, parseSnapshot, type Sale } from "../../app/lib/interest.ts";
import type { AddressRecord, PlanningResult, PropertyResearch } from "../../app/lib/research.ts";
import { researchPricing } from "./research-pricing.ts";

const addressEndpoint = "https://mapsq.six.nsw.gov.au/services/public/Address_Location";
const addressSource = "https://data.nsw.gov.au/data/en/dataset/address-location-service";
const principal = "https://mapprod3.environment.nsw.gov.au/arcgis/rest/services/ePlanning/Planning_Portal_Principal_Planning/MapServer";
const hazards = "https://mapprod3.environment.nsw.gov.au/arcgis/rest/services/ePlanning/Planning_Portal_Hazard/MapServer";
const nswAreas = { Orange: "2800", Bathurst: "2795", "South Bathurst": "2795", Dubbo: "2830" };
const streetTypes = "road|rd|street|st|avenue|ave|crescent|cres|close|cl|drive|dr|place|pl|lane|ln|circuit|cct|terrace|tce|parade|pde|court|ct|way|boulevard|bvd|highway|hwy|grove|gr|gardens|gdn|walk|rise|pass|view";

export function parseAddress(query: string) {
  const input = query.trim().replace(/[,]+/g, " ").replace(/\s+/g, " ");
  const found = new RegExp(`^(\\d{1,6}[a-z]?) ([a-z0-9 '-]{1,45}?) (${streetTypes}) (.+)$`, "i").exec(input);
  if (!found || input.length > 120) return null;
  const tail = found[4].replace(/\bNSW\b/ig, " ").trim();
  const postcode = /\b(\d{4})$/.exec(tail)?.[1] ?? "";
  const suburb = (postcode ? tail.slice(0, -4) : tail).trim();
  if ((!suburb && !postcode) || suburb && !/^[a-z][a-z '-]{1,40}$/i.test(suburb)) return null;
  return { houseNumber: found[1], roadName: found[2], roadType: found[3], suburb, postCode: postcode, projection: "EPSG:4326" };
}

function knownAddress(id: string): AddressRecord | null {
  const property = initialProperties.find(p => p.id === id);
  const point = property && locate(property);
  if (!property || !point) return null;
  return { id, address: point.address, suburb: point.city, state: "NSW",
    postcode: nswAreas[point.city as keyof typeof nswAreas] ?? null,
    location: {lat: point.lat, lng: point.lng}, sourceUrl: addressSource };
}

export async function searchOfficialAddress(query: string): Promise<AddressRecord[]> {
  const parsed = parseAddress(query);
  if (!parsed) return [];
  const parameters = new URLSearchParams(parsed);
  for (const [key, value] of parameters) if (!value) parameters.delete(key);
  const response = await fetch(addressEndpoint + "?" + parameters, { signal: AbortSignal.timeout(9_000), redirect: "error" });
  if (!response.ok) throw new Error("NSW address service unavailable");
  const data = await response.json();
  const results: AddressRecord[] = [];
  if (!Array.isArray(data?.addressResult?.addresses)) return results;
  for (const row of data.addressResult.addresses.slice(0, 15)) {
    const {houseNumberString, roadName, roadType, suburbName, postCode, objectId, addressPoint } = row;
    if (typeof houseNumberString !== "string" || houseNumberString.toUpperCase() !== parsed.houseNumber.toUpperCase() ||
      typeof suburbName !== "string" || parsed.suburb && suburbName.toLowerCase() !== parsed.suburb.toLowerCase() ||
      parsed.postCode && String(postCode) !== parsed.postCode ||
      typeof roadName !== "string" || roadName.toLowerCase() !== parsed.roadName.toLowerCase() ||
      typeof roadType !== "string" || !Number.isSafeInteger(objectId) || !Number.isFinite(addressPoint?.centreX) ||
      !Number.isFinite(addressPoint?.centreY) || addressPoint.centreX < 140 || addressPoint.centreX > 160 ||
      addressPoint.centreY < -38 || addressPoint.centreY > -27) continue;
    const street = houseNumberString + " " + roadName + " " + roadType;
    const existing = initialProperties.find(p => p.address.toLowerCase() === street.toLowerCase() &&
      (locate(p)?.city ?? p.city).toLowerCase() === suburbName.toLowerCase());
    const record: AddressRecord = {
      id: existing?.id ?? "NSW-" + objectId, address:street, suburb:suburbName, state:"NSW",
      postcode:/^\d{4}$/.test(String(postCode)) ? String(postCode) : null,
      location:{lng:addressPoint.centreX,lat:addressPoint.centreY}, sourceUrl: addressSource,
    };
    if (!results.some(r => r.id === record.id)) results.push(record);
  }
  const additions = results.filter(record => record.id.startsWith("NSW-"));
  if (additions.length) {
    const batch = getFirestore().batch();
    for (const record of additions) batch.set(getFirestore().collection("propertyAddresses").doc(record.id), record);
    await batch.commit();
  }
  return results;
}

export async function lookupAddress(id: string) {
  const known = knownAddress(id);
  if (known) return known;
  if (!/^NSW-\d{1,12}$/.test(id)) return null;
  const snapshot = await getFirestore().collection("propertyAddresses").doc(id).get();
  return snapshot.exists ? snapshot.data() as AddressRecord : null;
}

export function selectComparableSales(address: AddressRecord, facts: PropertyResearch["facts"], sales: Sale[]) {
  return sales.map(sale => {
    const distanceMetres = distance(address.location, sale);
    const sameStreetAddress = distanceMetres < 4;
    const landClose = facts && sale.land !== null && Math.abs(sale.land - facts.landArea) <= facts.landArea * .25;
    const match = (facts && landClose && sale.beds === facts.bedrooms && sale.baths === facts.bathrooms && distanceMetres <= 800)
      ? "Close match" as const : "Context" as const;
    return { ...sale, distanceMetres, match, sameStreetAddress };
  }).filter(sale => !sale.sameStreetAddress && sale.distanceMetres <= 2500)
    .sort((a, b) => Number(b.match === "Close match") - Number(a.match === "Close match") || a.distanceMetres - b.distanceMetres)
    .slice(0, 12).map(({sameStreetAddress: _, ...sale}) => sale);
}
export function indicativeRange(sales: PropertyResearch["sales"]): PropertyResearch["value"] {
  const prices = sales.filter(sale => sale.match === "Close match").map(sale => sale.price).sort((a,b) => a-b);
  if (prices.length < 3) return null;
  const quantile = (q: number) => {
    const index = q * (prices.length - 1);
    const lower = prices[Math.floor(index)];
    return lower + (prices[Math.ceil(index)] - lower) * (index % 1);
  };
  const midpoint = Math.round(quantile(.5) / 1000) * 1000;
  return {
    low: Math.floor(Math.min(quantile(.25), midpoint * .97) / 5000) * 5000, midpoint,
    high: Math.ceil(Math.max(quantile(.75), midpoint * 1.03) / 5000) * 5000,
    confidence: "Limited local evidence", count: prices.length,
  };
}

export async function readPropertyResearch(id: string): Promise<PropertyResearch | null> {
  const address = await lookupAddress(id);
  if (!address) return null;
  const property = initialProperties.find(p => p.id === id);
  const pricing = property ? researchPricing(property) : null;
  const facts = property ? { bedrooms:property.beds, bathrooms:property.baths, landArea:property.sqft,
    dwelling:property.type, sourceUrl:pricing?.listing.sourceUrl ?? null } : null;
  let saleSnapshot: string | null = null;
  let sales: PropertyResearch["sales"] = [];
  const db = getFirestore();
  // Operators can publish a rights-cleared research release without changing the map.
  const published = (await db.collection("researchSales").doc("current").get()).data();
  const data = published ?? (await db.collection("interestMaps").doc("nsw-20261216-v1").get()).data();
  if (data?.asOf && data.sales) {
    const items = parseSnapshot(data.sales, published ? "NSW" : "research sample");
    const asOf = Date.parse(data.asOf);
    if (Number.isFinite(asOf)) {
      const latest = items.filter(s => {
        const month = Date.parse("1 " + s.month + " UTC");
        return Number.isFinite(month) && month <= asOf && asOf - month <= 370 * 86400000;
      });
      saleSnapshot = data.asOf;
      sales = selectComparableSales(address, facts, latest);
    }
  }
  return {
    address, facts, sales, saleSnapshot, value:indicativeRange(sales),
    guide: pricing ? { amount:pricing.listing.amount, checkedAt:pricing.listing.observedAt, sourceUrl:pricing.listing.sourceUrl } : null,
    publishedResaleScenario: property?.arv ?? null,
  };
}

export async function screenPlanning(id: string): Promise<PlanningResult | null> {
  const address = await lookupAddress(id);
  if (!address) return null;
  const layers = [
    {name:"Land zoning", sourceUrl:principal + "/19", fields:"SYM_CODE,LAY_CLASS,EPI_NAME"},
    {name:"EPI heritage", sourceUrl:principal + "/16", fields:"*"},
    {name:"Bushfire prone land", sourceUrl:hazards + "/229", fields:"*"},
    {name:"Flood planning", sourceUrl:hazards + "/230", fields:"*"},
  ];
  const {lng,lat}=address.location;
  const checks = await Promise.all(layers.map(async ({ name, sourceUrl, fields }) => {
    try {
      const query = new URLSearchParams({f:"json", where:"1=1", geometry:lng+","+lat, geometryType:"esriGeometryPoint",
        inSR:"4326", outFields:fields, returnGeometry:"false", resultRecordCount:"8"});
      const response = await fetch(sourceUrl+"/query?"+query, {signal:AbortSignal.timeout(9_000),redirect:"error"});
      if (!response.ok) throw new Error("Layer unavailable");
      const data = await response.json();
      if (!Array.isArray(data.features)) throw new Error("Layer did not return features");
      const labels: string[] = name === "Land zoning" ? data.features.map(({attributes:a}: {attributes:Record<string,unknown>}) =>
        [a?.SYM_CODE,a?.LAY_CLASS,a?.EPI_NAME].filter(v => typeof v === "string").join(" · ")).filter(Boolean) : [];
      return {name,sourceUrl,status:data.features.length ? "Mapped at address point" as const : "No match at address point" as const,
        labels:[...new Set(labels)]};
    } catch {
      return {name,sourceUrl,status:"Unavailable" as const,labels:[]};
    }
  }));
  return { checkedAt:new Date().toISOString(), layers:checks };
}
