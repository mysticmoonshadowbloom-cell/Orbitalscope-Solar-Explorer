import React,{useCallback,useEffect,useState}from"react";
import "./data-status.css";

const FEEDS=[
 {id:"neows",name:"NASA NeoWs · Near-Earth objects",url:"/api/nasa/neo-feed?days=1",keys:["items"],source:"NASA"},
 {id:"comets",name:"JPL SBDB · Comet catalogue",url:"/api/space/comets",keys:["items"],source:"JPL"},
 {id:"horizons",name:"JPL Horizons · Small-body vectors",url:"/api/data?resource=smallbody-vectors&spkid=2000001",keys:["rows"],source:"JPL"},
 {id:"donki",name:"NASA DONKI · Space weather",url:"/api/nasa/space-weather",keys:["items"],source:"NASA"},
 {id:"exoplanets",name:"NASA Exoplanet Archive",url:"/api/nasa/exoplanets",keys:["items"],source:"NASA"},
 {id:"apod",name:"NASA APOD · Astronomy images",url:"/api/nasa/apod",keys:["items"],source:"NASA"}
];
function usable(payload,keys){for(const key of keys){if(Array.isArray(payload?.[key])&&payload[key].length>0)return payload[key].length;}return 0;}
export default function DataStatus({compact=false}){
 const[records,setRecords]=useState({}),[checking,setChecking]=useState(false),[checkedAt,setCheckedAt]=useState("");
 const check=useCallback(async()=>{
  setChecking(true);
  const results=await Promise.all(FEEDS.map(async feed=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
   try{const response=await fetch(feed.url,{headers:{Accept:"application/json"},signal:controller.signal});const payload=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(payload.error||"HTTP "+response.status);
    const count=usable(payload,feed.keys);if(!count)throw new Error("No usable records returned");
    return [feed.id,{state:"live",count,detail:"Live response received"}];
   }catch(error){return [feed.id,{state:"offline",count:0,detail:error.name==="AbortError"?"Request timed out":error.message||"Feed unavailable"}];}
   finally{clearTimeout(timer);}
  }));
  setRecords(Object.fromEntries(results));setCheckedAt(new Date().toISOString());setChecking(false);
 },[]);
 useEffect(()=>{check();},[check]);
 const live=Object.values(records).filter(x=>x.state==="live").length,complete=Object.keys(records).length===FEEDS.length;
 return <section className={compact?"ds-status ds-compact":"ds-status"}>
  <div className="ds-heading"><div><b>LIVE FEED HEALTH</b><small>{complete?live+" of "+FEEDS.length+" feeds responding":"Checking each source independently"}</small></div><button type="button" onClick={check} disabled={checking}>{checking?"Checking…":"Refresh status"}</button></div>
  {!compact&&<div className="ds-list">{FEEDS.map(feed=>{const item=records[feed.id];return <article className="ds-row" key={feed.id}><div><b>{feed.name}</b><small>{item?.detail||"Checking connection…"}</small></div><span className={"ds-state "+(item?.state||"pending")}>{item?.state==="live"?"LIVE":item?.state==="offline"?"OFFLINE":"CHECKING"}</span></article>})}
  <div className="ds-foot">{checkedAt?"Last checked "+new Date(checkedAt).toLocaleString():"Waiting for first check"} · LIVE requires a successful response containing records.</div></div>}
  {compact&&<div className="ds-compact-summary">{complete?live+" live · "+(FEEDS.length-live)+" offline":"Checking feeds…"}</div>}
 </section>;
}
