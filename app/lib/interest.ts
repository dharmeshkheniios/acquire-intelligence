import type {Property} from "../data";
import type {Evidence} from "./finance";

export type Point = {lng:number; lat:number};
export type Sale = Point & {
  id:string; address:string; city:string; price:number; month:string; url:string;
  beds:number; baths:number; land:number|null;
};

// NSW Geocoded Addressing Theme. Match the street and locality, never a portfolio index.
const addresses: [string,string,number,number][] = [
  ["30 Leura Road","Orange",149.1133705,-33.3019881],
  ["39 Namatjira Crescent","Orange",149.0924865,-33.2973205],
  ["36 Laurel Avenue","Orange",149.0793999,-33.2961933],
  ["27 Prince Street","Orange",149.091078,-33.2755498],
  ["86 Margaret Street","Orange",149.0945087,-33.2704954],
  ["96 Durham Street","Bathurst",149.580565,-33.4135524],
  ["19 College Road","South Bathurst",149.5693056,-33.4372054],
  ["222 Rocket Street","Bathurst",149.5687596,-33.421309],
  ["208 Seymour Street","Bathurst",149.5745818,-33.4281153],
  ["155 Rocket Street","Bathurst",149.5713709,-33.4225061]
];
export function locate(p: Pick<Property,"address"|"city"|"state"|"id">) {
  const normal = (s:string)=>s.trim().toLowerCase().replace(/\s+/g," ");
  const row = addresses.find(([a,c])=> normal(p.state)==="nsw" && normal(a)===normal(p.address)
    && (normal(c)===normal(p.city) || (p.id==="AU-07" && c==="South Bathurst" && p.city==="Bathurst")));
  if(!row)return null;
  const [address,city,lng,lat]=row;
  return {address,city,lng,lat};
}

const rad = Math.PI/180;
export function distance(a:Point,b:Point){
  const h=Math.sin((a.lat-b.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lng-b.lng)*rad/2)**2;
  return Math.round(12742017.6*Math.asin(Math.sqrt(h)));
}
export function projected({lng,lat}:Point){
  return {x:6378137*lng*rad,y:6378137*Math.asinh(Math.tan(lat*rad))};
}
// Actual EPSG:3857 image extents returned by NSW Base Map export.
export const sheets = {
  leura:{x:16599173.563285716,y:-3935459.37710,w:2240,h:1680},
  orange:{x:16597402.11880471,y:-3933061.1698881174,w:8000,h:8000},
  bathurst:{x:16650835.474385481,y:-3951852.433091998,w:6400,h:6400},
};
export function priceBand(price:number,thresholds:number[]){
  return price<thresholds[0]?0:price<thresholds[1]?1:2;
}
export function parseSnapshot(raw:string, coverage:"research sample"|"NSW"="research sample"):Sale[]{
  const items=JSON.parse(raw);
  if(!Array.isArray(items)||!items.length||new Set(items.map(s=>s.id)).size!==items.length||
    !items.every(s=>typeof s.id==="string" && /^\d+$/.test(s.id) && typeof s.address==="string" &&
      (coverage==="NSW" ? typeof s.city==="string" && s.city.trim().length>0 && s.city.length<=80 :
        ["Orange","Bathurst","South Bathurst"].includes(s.city)) && Number.isInteger(s.price) && s.price>0 &&
      Number.isFinite(s.lat)&&Number.isFinite(s.lng) &&
      (coverage==="NSW" ? s.lat< -27&&s.lat> -38&&s.lng>140&&s.lng<160 : s.lat< -33&&s.lat> -34&&s.lng>149&&s.lng<150) &&
      typeof s.month==="string" && Number.isInteger(s.beds) && Number.isInteger(s.baths) &&
      (s.land===null || Number.isFinite(s.land)&&s.land>0) && typeof s.url==="string" &&
      /^https:\/\/[a-z0-9.-]+\.(?:com|gov)\.au\//.test(s.url)))
    throw new Error("Invalid sales snapshot");
  return items;
}
export function saleEvidence(s:Sale,asOf:string):Evidence {
  return {id:"nsw-"+s.id,kind:"Reported sale",address:s.address+", "+s.city,value:s.price,
    date:asOf,url:s.url,note:"Reported sold in "+s.month+" · "+s.beds+" bed · "+s.baths+" bath"+
      (s.land?" · "+s.land+" m² land":""),similar:false};
}
