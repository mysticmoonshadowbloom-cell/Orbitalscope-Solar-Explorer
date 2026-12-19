import React,{useMemo,useState}from"react";
import{FACTS}from"./PlanetaryFacts.jsx";
import"./planet-comparison.css";

const VALUES={
 Mercury:{massEarth:0.0553,distanceAU:0.387,periodDays:88,gravity:3.7},
 Venus:{massEarth:0.815,distanceAU:0.723,periodDays:224.7,gravity:8.9},
 Earth:{massEarth:1,distanceAU:1,periodDays:365.25,gravity:9.8},
 Mars:{massEarth:0.1074,distanceAU:1.524,periodDays:687,gravity:3.7},
 Jupiter:{massEarth:317.8,distanceAU:5.203,periodDays:4331,gravity:23.1},
 Saturn:{massEarth:95.2,distanceAU:9.58,periodDays:10747,gravity:9.0},
 Uranus:{massEarth:14.5,distanceAU:19.2,periodDays:30589,gravity:8.7},
 Neptune:{massEarth:17.1,distanceAU:30.1,periodDays:59800,gravity:11},
 Ceres:{massEarth:0.000157,distanceAU:2.77,periodDays:1680,gravity:0.27},
 Pluto:{massEarth:0.00218,distanceAU:39.5,periodDays:90560,gravity:0.62},
 Haumea:{massEarth:0.00067,distanceAU:43.1,periodDays:285*365.25},
 Makemake:{distanceAU:45.8,periodDays:305*365.25},
 Eris:{massEarth:0.00278,distanceAU:67.7,periodDays:557*365.25,gravity:0.82}
};
const METRICS=[
 {key:"diameter",label:"Reference diameter",ta:"குறிப்பீட்டு விட்டம்",unit:"km",get:x=>x.diameter},
 {key:"massEarth",label:"Mass",ta:"நிறை",unit:"Earth masses",get:x=>VALUES[x.name]?.massEarth},
 {key:"gravity",label:"Surface gravity",ta:"மேற்பரப்பு ஈர்ப்பு",unit:"m/s²",get:x=>VALUES[x.name]?.gravity},
 {key:"distanceAU",label:"Mean distance from Sun",ta:"சூரியனிலிருந்து சராசரித் தூரம்",unit:"AU",get:x=>VALUES[x.name]?.distanceAU},
 {key:"periodDays",label:"Orbital period",ta:"சுற்றுப்பாதைக் காலம்",unit:"Earth days",get:x=>VALUES[x.name]?.periodDays}
];
const fmt=(n)=>n==null?"Not available":n.toLocaleString("en-US",{maximumFractionDigits:5});
export default function PlanetComparison(){
 const[kind,setKind]=useState("Planet"),[leftName,setLeftName]=useState("Earth"),[rightName,setRightName]=useState("Mars");
 const choices=useMemo(()=>FACTS.filter(x=>x.kind===kind),[kind]);
 const left=choices.find(x=>x.name===leftName)||choices[0],right=choices.find(x=>x.name===rightName)||choices[1]||choices[0];
 const changeKind=v=>{setKind(v);const next=FACTS.filter(x=>x.kind===v);setLeftName(next[0].name);setRightName(next[1]?.name||next[0].name)};
 return <section className="planet-compare">
  <header className="pc-hero"><span>SCIENTIFIC COMPARISON · 13 WORLDS</span><h2>Compare worlds</h2><p>Compare two planets or two dwarf planets using the same units and reference basis. Missing measurements stay blank rather than being estimated.</p></header>
  <div className="pc-controls">
   <label>WORLD TYPE<select value={kind} onChange={e=>changeKind(e.target.value)}><option>Planet</option><option>Dwarf planet</option></select></label>
   <label>WORLD A<select value={left.name} onChange={e=>setLeftName(e.target.value)}>{choices.map(x=><option key={x.name}>{x.name}</option>)}</select></label>
   <label>WORLD B<select value={right.name} onChange={e=>setRightName(e.target.value)}>{choices.map(x=><option key={x.name}>{x.name}</option>)}</select></label>
  </div>
  <div className="pc-worlds"><article><small>WORLD A</small><h3>{left.name}</h3><span>{left.group}</span><b>{fmt(left.diameter)} km</b><em>Reference diameter · குறிப்பீட்டு விட்டம்</em></article><article><small>WORLD B</small><h3>{right.name}</h3><span>{right.group}</span><b>{fmt(right.diameter)} km</b><em>Reference diameter · குறிப்பீட்டு விட்டம்</em></article></div>
  <div className="pc-table-wrap"><table className="pc-table"><thead><tr><th>Parameter</th><th>{left.name}</th><th>{right.name}</th><th>Comparison</th></tr></thead><tbody>{METRICS.map(m=>{const a=m.get(left),b=m.get(right),ratio=a>0&&b>0?b/a:null;return <tr key={m.key}><th><b>{m.label}</b><small>{m.ta} · {m.unit}</small></th><td>{fmt(a)}</td><td>{fmt(b)}</td><td>{ratio==null?"—":ratio>=1?right.name+" is "+fmt(ratio)+"×":left.name+" is "+fmt(1/ratio)+"×"}</td></tr>})}</tbody></table></div>
  <section className="pc-bars"><h3>Relative scale</h3><p>Each pair of bars uses its own parameter scale. Longer bar means a larger numerical value, not a better or more important world.</p>{METRICS.map(m=>{const a=m.get(left),b=m.get(right),max=Math.max(a||0,b||0);return <div className="pc-bar-group" key={m.key}><b>{m.label}</b><div className="pc-bar-line"><span>{left.name}</span><div><i style={{width:a==null?"0%":Math.max(2,a/max*100)+"%"}}/></div><strong>{fmt(a)}</strong></div><div className="pc-bar-line"><span>{right.name}</span><div><i className="second" style={{width:b==null?"0%":Math.max(2,b/max*100)+"%"}}/></div><strong>{fmt(b)}</strong></div></div>})}</section>
  <div className="pc-note"><b>Method and limitations:</b> Diameter values are rounded reference diameters from the fact-sheet dataset; source definitions can differ (for example, equatorial versus mean diameter). Mass is normalized to Earth mass; distance is in AU; orbital period is in Earth days. Haumea and Makemake orbital periods are approximate conversions from rounded years. Makemake's mass and surface gravity are not supplied here; Haumea's gravity is not supplied. Gas-giant gravity is measured at a reference atmospheric pressure level, not a solid surface. See the source references below for definitions and caveats.</div>
  <div className="pc-sources"><a href="https://ssd.jpl.nasa.gov/planets/phys_par.html" target="_blank" rel="noreferrer">JPL Planetary Physical Parameters ↗</a><a href="https://nssdc.gsfc.nasa.gov/planetary/factsheet/" target="_blank" rel="noreferrer">NASA NSSDC Planetary Fact Sheet ↗</a></div>
 </section>;
}
