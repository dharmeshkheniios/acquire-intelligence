import type {Evidence} from "./finance";
export const seedEvidence:Record<string,Evidence[]>={
 "AU-01":[
 {id:"a1",kind:"Listing price",address:"30 Leura Road, Orange",value:499000,date:"2026-12-15",url:"https://www.domain.com.au/30-leura-road-orange-nsw-2800-2021371277",note:"Advertised asking price, not a completed sale.",similar:false},
 {id:"a2",kind:"Current-value estimate",address:"30 Leura Road, Orange",value:490000,date:"2026-12-07",url:"https://www.property.com.au/nsw/orange-2800/leura-rd/30-pid-995519/",note:"Published property-level current-value estimate; not ARV.",similar:false},
 {id:"a3",kind:"Current-value estimate",address:"30 Leura Road, Orange",value:469000,date:"2026-12-02",url:"https://propradar.com.au/properties/e4628d27",note:"Published current-value estimate; not resale after works.",similar:false},
 {id:"a4",kind:"Market reference",address:"Orange NSW 2800",value:725000,date:"2026-12-15",url:"https://www.domain.com.au/sold-listings/orange-nsw-2800/house/3-bedrooms/",note:"Median of five broad area reported sales; not property-matched or an appraisal.",similar:false}],
 "AU-06":[{id:"b1",kind:"Listing price",address:"96 Durham Street, Bathurst",value:539000,date:"2026-12-15",url:"https://www.property.com.au/nsw/bathurst-2795/durham-st/96-pid-529056/",note:"Later source snapshot; status/availability needs confirmation.",similar:false},{id:"b2",kind:"Current-value estimate",address:"96 Durham Street, Bathurst",value:513000,date:"2026-12-07",url:"https://www.property.com.au/nsw/bathurst-2795/durham-st/96-pid-529056/",note:"Published current value; no renovation appraisal.",similar:false}]
};
