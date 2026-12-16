export type Activity={
  id:string; propertyId:string; contactId:string; title:string; date:string;
  type:"Follow-up"|"Inspection"|"Offer"|"Due diligence"|"Call"|"SMS"|"Email";
  amount:number; status:"Open"|"Done"|"Draft"|"Sent"|"Accepted"|"Declined"|"Withdrawn";
};
export function today(){
  return new Intl.DateTimeFormat("sv-SE",{timeZone:"Australia/Sydney"}).format(new Date());
}
export function ongoing(a:Activity){
  return ["Open","Draft","Sent"].includes(a.status);
}
export function communication(type:Activity["type"]){
  return type==="Call"||type==="SMS"||type==="Email";
}
export function agenda(items:Activity[],view:string,date:string){
  return items.filter(a=>{
    if(view==="Offers")return a.type==="Offer";
    if(view==="Communications")return communication(a.type);
    if(view==="Completed")return !ongoing(a);
    return ongoing(a)&&(view!=="Due now"||a.date<=date);
  }).sort((a,b)=>a.date.localeCompare(b.date));
}
