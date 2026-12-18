import React,{useEffect,useMemo,useState}from"react";
import"./sky-calendar.css";
const M=["January","February","March","April","May","June","July","August","September","October","November","December"];
const SHOWERS=[
 {name:"Quadrantids",start:[12,28],end:[1,12],peak:[1,3],note:"Short, often sharp peak; radiant in Boötes."},
 {name:"Lyrids",start:[4,14],end:[4,30],peak:[4,22],note:"Moderate shower; moonlight and local darkness affect rates."},
 {name:"Eta Aquariids",start:[4,19],end:[5,28],peak:[5,6],note:"Often favourable before dawn; radiant in Aquarius."},
 {name:"Southern Delta Aquariids",start:[7,12],end:[8,23],peak:[7,31],note:"Broad activity period; southern latitudes are generally favoured."},
 {name:"Perseids",start:[7,17],end:[8,24],peak:[8,12],note:"Northern-sky shower; peak rates vary by year."},
 {name:"Orionids",start:[10,2],end:[11,7],peak:[10,21],note:"Radiant in Orion; observing conditions vary."},
 {name:"Leonids",start:[11,6],end:[11,30],peak:[11,17],note:"Rates can vary substantially between years."},
 {name:"Geminids",start:[12,4],end:[12,17],peak:[12,14],note:"Often a strong annual shower; dark skies improve viewing."},
 {name:"Ursids",start:[12,17],end:[12,26],peak:[12,22],note:"Usually modest activity; radiant near Ursa Minor."}
];
const MONTH_NUM={January:1,February:2,March:3,April:4,May:5,June:6,July:7,August:8,September:9,October:10,November:11,December:12};
function utcDate(year,month,day,time="00:00"){const m=Number(month)||MONTH_NUM[month]||1;const [h,min]=String(time||"00:00").split(":").map(Number);return new Date(Date.UTC(Number(year),m-1,Number(day),h||0,min||0));}
function local(value,opts={}){return value.toLocaleString(undefined,{year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",timeZoneName:"short",...opts});}
function showersFor(year){return SHOWERS.map(s=>{const peak=utcDate(year,s.peak[0],s.peak[1]);const startYear=s.start[0]>s.end[0]?year-1:year;const endYear=s.start[0]>s.end[0]?year:year;const start=utcDate(startYear,s.start[0],s.start[1]);const end=utcDate(endYear,s.end[0],s.end[1]);return{id:"shower-"+s.name,category:"Meteor shower",title:s.name+" meteor shower",date:peak,start,end,hasTime:false,detail:s.note,tag:"Typical peak window"};});}
export default function SkyCalendar(){
 const[year,setYear]=useState(new Date().getFullYear()),[month,setMonth]=useState("All"),[filter,setFilter]=useState("All"),[payload,setPayload]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{let active=true;setBusy(true);setError("");setPayload(null);fetch("/api/sky-calendar?year="+year,{headers:{Accept:"application/json"}}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||"Calendar request failed");return d;}).then(d=>{if(active)setPayload(d);}).catch(e=>{if(active)setError(e.message||"Unable to load annual astronomy data.");}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[year]);
 const events=useMemo(()=>{if(!payload)return[];const list=[];
  (payload.seasons||[]).forEach((x,i)=>{const date=utcDate(x.year||year,x.month,x.day,x.time);list.push({id:"season-"+i,category:["Equinox","Solstice"].includes(x.phenom)?"Season":"Earth orbit",title:x.phenom==="Equinox"?(Number(x.month)===3?"March Equinox":"September Equinox"):x.phenom==="Solstice"?(Number(x.month)===6?"June Solstice":"December Solstice"):x.phenom,date,start:date,end:date,hasTime:true,detail:"USNO-computed astronomical event. The moment is global; the local clock time depends on your time zone.",tag:"Computed UTC event"});});
  (payload.moonPhases||[]).forEach((x,i)=>{const date=utcDate(x.year||year,x.month,x.day,x.time);list.push({id:"moon-"+i,category:"Moon phase",title:x.phase,date,start:date,end:date,hasTime:true,detail:"Primary lunar phase calculated by the U.S. Naval Observatory.",tag:"Computed UTC event"});});
  (payload.solarEclipses||[]).forEach((x,i)=>{const date=utcDate(x.year||year,x.month,x.day,"00:00");list.push({id:"eclipse-"+i,category:"Solar eclipse",title:x.event||"Solar eclipse",date,start:date,end:date,hasTime:false,detail:"Global eclipse listing. Local circumstances and whether the eclipse is visible at your site require a separate location-specific calculation.",tag:"Global event"});});
  list.push(...showersFor(year));return list.sort((a,b)=>a.date-b.date);
 },[payload,year]);
 const shown=events.filter(e=>(filter==="All"||e.category===filter)&&(month==="All"||e.date.getUTCMonth()===M.indexOf(month)));
 return <section className="skycal-page">
  <div className="skycal-head"><div><label>USNO · YEAR-SPECIFIC ASTRONOMICAL DATA</label><h2>Sky & Astronomy Calendar</h2><p>Computed lunar phases, equinoxes, solstices and solar-eclipse dates, alongside clearly labelled annual meteor-shower windows.</p></div><div className="skycal-year"><button onClick={()=>setYear(y=>Math.max(1700,y-1))} disabled={year<=1700}>‹</button><b>{year}</b><button onClick={()=>setYear(y=>Math.min(2100,y+1))} disabled={year>=2100}>›</button></div></div>
  <div className="skycal-controls"><label>MONTH<select value={month} onChange={e=>setMonth(e.target.value)}><option>All</option>{M.map(m=><option key={m}>{m}</option>)}</select></label><label>EVENT TYPE<select value={filter} onChange={e=>setFilter(e.target.value)}>{["All","Moon phase","Season","Earth orbit","Solar eclipse","Meteor shower"].map(x=><option key={x}>{x}</option>)}</select></label><span>{events.length} events in {year}</span></div>
  {busy&&<div className="skycal-loading">Loading year-specific USNO data…</div>}
  {error&&<div className="skycal-error" role="alert">{error}</div>}
  {!busy&&payload&&shown.length===0&&<div className="skycal-loading">No events match this month and event type.</div>}
  {shown.map(e=><article className="skycal-event" key={e.id}><div className="skycal-date"><b>{e.date.toLocaleDateString(undefined,{day:"2-digit",month:"short"})}</b><small>{e.date.toLocaleDateString(undefined,{weekday:"short"})}</small>{e.hasTime&&<small>{e.date.toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit",timeZoneName:"short"})}</small>}</div><div className="skycal-copy"><span className="skycal-category">{e.category}</span><h3>{e.title}</h3><p>{e.detail}</p>{e.category==="Meteor shower"&&<small>Activity window: {e.start.toLocaleDateString(undefined,{day:"numeric",month:"short"})} – {e.end.toLocaleDateString(undefined,{day:"numeric",month:"short"})}. Peak date is a typical annual reference, not a guaranteed exact maximum.</small>}</div><span className="skycal-tag">{e.tag}</span></article>)}
  {payload&&<div className="skycal-note">USNO source retrieved {new Date(payload.fetchedAt||Date.now()).toLocaleString()}. USNO lunar phases and seasons are year-specific computed events. Solar-eclipse listings are global and do not establish local visibility. Meteor-shower dates are recurring reference windows; the exact annual peak, radiant altitude, weather and moonlight conditions should be checked separately.</div>}
  <footer className="skycal-sources"><a href="https://aa.usno.navy.mil/data/api" target="_blank" rel="noreferrer">USNO Astronomical Applications API</a><a href="https://www.imo.net/observations/meteor-shower-calendar/" target="_blank" rel="noreferrer">International Meteor Organization shower calendar</a></footer>
 </section>;
}
