import type { Contact, Property } from "../data";

export function parseContactCsv(csv: string, properties: Property[], current: Contact[]) {
  if (csv.length > 100_000) throw new Error("Use a contact CSV under 100 KB.");
  const rows: string[][] = [];
  let row: string[] = [], value = "", quoted = false, closed = false;
  const pushCell = () => { row.push(value.trim()); value = ""; closed = false; };
  const pushRow = () => { pushCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  const source = csv.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch !== '"') value += ch;
      else if (source[i+1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === ",") pushCell();
    else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && source[i+1] === "\n") i++;
      pushRow();
    } else if (ch === '"' && value === "" && !closed) quoted = true;
    else if (closed || ch === '"') throw new Error("The CSV contains an invalid quoted field.");
    else value += ch;
  }
  if (quoted) throw new Error("The CSV has an unclosed quote.");
  pushRow();
  if (rows.length < 2 || rows.length > 101) throw new Error("Include a header and 1–100 contacts per import.");
  const header = rows.shift()!.map(x=>x.toLowerCase());
  if (!header.includes("name") || header.some((field,i)=>header.indexOf(field)!==i)) {
    throw new Error("Include a name column and use each column heading only once.");
  }
  const phones = new Set(current.map(x=>x.phone.replace(/[^0-9]/g,"")).filter(Boolean));
  const emails = new Set(current.map(x=>x.email.toLowerCase()).filter(Boolean));
  const names = new Set(current.filter(x=>!x.phone&&!x.email).map(x=>x.name.toLowerCase()));
  const entries: Omit<Contact,"id">[] = [];
  const issues: string[] = [];
  rows.forEach((cells,index)=>{
    const get = (key:string) => cells[header.indexOf(key)] ?? "";
    const name=get("name"),email=get("email").toLowerCase(),phone=get("phone"),key=phone.replace(/[^0-9]/g,""),propertyId=get("propertyid");
    if (cells.length!==header.length || !name || name.length>120 || email.length>180 ||
      email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || phone.length>45 ||
      propertyId&&!properties.some(p=>p.id===propertyId)) {
      issues.push("Contact "+(index+1)+": invalid name, email, phone, property ID or column count.");
    } else if (email&&emails.has(email) || key&&phones.has(key) || !email&&!key&&names.has(name.toLowerCase())) {
      issues.push("Contact "+(index+1)+": possible duplicate.");
    } else {
      if (email) emails.add(email);
      if (key) phones.add(key);
      if (!email&&!key) names.add(name.toLowerCase());
      entries.push({name,email,phone,propertyId,role:get("role").slice(0,60)||"Other",status:"New"});
    }
  });
  return {entries,issues};
}
