import { withAstronomyContract } from "../lib/astronomy-contract.js";
const BODIES={mercury:"199",venus:"299",earth:"399",mars:"499",jupiter:"599",saturn:"699",uranus:"799",neptune:"899",pluto:"999"};
const json=(res,status,data,cache="s-maxage=300")=>{res.setHeader("Cache-Control",cache);return res.status(status).json(data);};
const bounded=(value,fallback,min,max)=>Math.max(min,Math.min(max,Number.parseInt(value||String(fallback),10)||fallback));
function parseCsv(text){
  const rows=[];let row=[],field="",quoted=false;
  for(let i=0;i<text.length;i++){const c=text[i],next=text[i+1];
    if(quoted){if(c==='"'&&next==='"'){field+='"';i++;}else if(c==='"'){quoted=false;}else{field+=c;}}
    else if(c==='"'){quoted=true;}
    else if(c===","){row.push(field);field="";}
    else if(c==="\n"){row.push(field);rows.push(row);row=[];field="";}
    else if(c!=="\r"){field+=c;}
  }
  if(field.length||row.length){row.push(field);rows.push(row);}
  const headers=(rows.shift()||[]).map(x=>x.trim());
  return rows.filter(r=>r.length===headers.length).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]])));
}
async function comet(req,res){const u=new URL("https://ssd-api.jpl.nasa.gov/sbdb_query.api");u.searchParams.set("sb-kind","c");u.searchParams.set("sb-xfrag","1");u.searchParams.set("fields","spkid,pdes,full_name,epoch,e,q,a,i,per,tp,moid,diameter");u.searchParams.set("limit",String(bounded(req.query?.limit,30,5,100)));u.searchParams.set("sort","full_name");const r=await fetch(u,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error("JPL SBDB HTTP "+r.status);const d=await r.json();if(d.code&&d.code!==200)throw new Error(d.message||"JPL query failed");const fields=d.fields||[],items=(d.data||[]).map(row=>Object.fromEntries(fields.map((f,i)=>[f,row[i]])));const fetchedAt=new Date().toISOString();return json(res,200,withAstronomyContract({source:"NASA/JPL SBDB Query API",sourceUrl:"https://ssd-api.jpl.nasa.gov/doc/sbdb_query.html",fetchedAt,count:items.length,items},{provider:"NASA/JPL Small-Body Database",temporalBasis:"catalogue orbital solution; per-object epoch is supplied in the epoch field",units:{e:"dimensionless",q:"AU",a:"AU",i:"degrees",per:"days",moid:"AU",diameter:"km"},uncertainty:"No covariance or uncertainty values are included in this query response.",limitations:["Catalogue elements are not a propagated live position.","Check each record's epoch before comparing orbital elements."]}),"s-maxage=21600, stale-while-revalidate=43200");}
async function fireballs(req,res){const u=new URL("https://ssd-api.jpl.nasa.gov/fireball.api");u.searchParams.set("limit",String(bounded(req.query?.limit,50,10,100)));const r=await fetch(u,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error("CNEOS Fireball HTTP "+r.status);const d=await r.json(),fields=d.fields||[],items=(d.data||[]).map(row=>Object.fromEntries(fields.map((f,i)=>[f,row[i]])));const fetchedAt=new Date().toISOString();return json(res,200,withAstronomyContract({source:"NASA/JPL CNEOS Fireball Data",sourceUrl:"https://ssd-api.jpl.nasa.gov/doc/fireball.html",fetchedAt,count:items.length,items},{provider:"NASA/JPL Center for Near-Earth Object Studies",temporalBasis:"reported fireball event observations",units:{},uncertainty:"Provider fields and measurement precision vary by event.",limitations:["Reported events are not a forecast.","Missing geographic or energy fields remain unavailable."]}),"s-maxage=3600, stale-while-revalidate=7200");}
async function meteorites(req,res){
  const nasaJsonUrl="https://data.nasa.gov/docs/legacy/meteorite_landings/Meteorite_Landings.json";
  const mirrorCsvUrl="https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2019/2019-06-11/meteorites.csv";
  let records=null,sourceUrl=nasaJsonUrl,sourceLabel="NASA Open Data · Meteoritical Society";
  try{
    const r=await fetch(nasaJsonUrl,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(12000)});
    if(r.ok){
      const payload=await r.json();
      records=Array.isArray(payload)?payload:(Array.isArray(payload?.data)?payload.data:(Array.isArray(payload?.results)?payload.results:null));
    }
  }catch(error){console.warn("NASA meteorite archive unavailable; trying mirrored catalogue:",error.message);}
  if(!records||records.length===0){
    const r=await fetch(mirrorCsvUrl,{headers:{Accept:"text/csv"},signal:AbortSignal.timeout(20000)});
    if(!r.ok)throw new Error("NASA archive and catalogue mirror unavailable (HTTP "+r.status+")");
    const csv=await r.text();
    if(!csv||csv.length<100||!csv.toLowerCase().includes("reclat")&&!csv.toLowerCase().includes("lat"))throw new Error("Meteorite catalogue mirror returned an unexpected CSV format");
    records=parseCsv(csv);
    sourceUrl=mirrorCsvUrl;
    sourceLabel="Meteoritical Society meteorite catalogue · TidyTuesday archival mirror of NASA dataset";
  }
  const num=value=>{const n=Number(value);return Number.isFinite(n)?n:null;};
  const limit=bounded(req.query?.limit,200,10,500);
  const items=records.map(x=>{
    const yearValue=x.year??x.year_date??x.yearDate;
    const yearMatch=String(yearValue??"").match(/\d{4}/);
    return {
      name:x.name||x.place||"Unnamed",
      id:x.id??x.cartodb_id??null,
      recclass:x.recclass||x.class||x.type_of_meteorite||null,
      massGrams:x["mass (g)"]??x.mass_g??x.mass??null,
      fall:x.fall||x.fell_found||null,
      year:yearMatch?Number(yearMatch[0]):null,
      reclat:num(x.reclat??x.lat??x.latitude??x.coordinate_1),
      reclong:num(x.reclong??x.long??x.longitude??x.coordinates_2)
    };
  }).filter(x=>x.reclat!==null&&x.reclong!==null&&x.reclat>=-90&&x.reclat<=90&&x.reclong>=-180&&x.reclong<=180&&!(x.reclat===0&&x.reclong===0))
    .sort((a,b)=>(b.year||0)-(a.year||0)).slice(0,limit);
  const fetchedAt=new Date().toISOString();
  return json(res,200,withAstronomyContract({source:sourceLabel,sourceUrl,nasaCatalogUrl:"https://data.nasa.gov/dataset/meteorite-landings",fetchedAt,count:items.length,items},{provider:"NASA Open Data / Meteoritical Society; fallback copy via TidyTuesday",temporalBasis:"historical reported recovery record",epoch:{datasetLastUpdated:"2025-05-29"},units:{massGrams:"g",reclat:"degrees",reclong:"degrees"},coordinateFrame:"WGS84 geographic latitude/longitude as supplied by dataset",uncertainty:"Record-level positional uncertainty is not supplied in this response.",limitations:["This is a historical recovery catalogue, not a live meteorite-fall feed.","If NASA's legacy download is unavailable, the API uses a community archival mirror of the same NASA dataset.","Records with missing coordinates, invalid geographic bounds, or placeholder 0,0 coordinates are excluded."]}),"s-maxage=21600, stale-while-revalidate=43200");
}
async function ephemeris(req,res){const body=String(req.query?.body||"earth").toLowerCase();if(!BODIES[body])return json(res,400,{error:"Unsupported Solar System body"});const start=new Date(),end=new Date(start.getTime()+2*86400000),date=d=>d.toISOString().slice(0,10),u=new URL("https://ssd.jpl.nasa.gov/api/horizons.api");const p={format:"json",COMMAND:"'"+BODIES[body]+"'",OBJ_DATA:"'YES'",MAKE_EPHEM:"'YES'",EPHEM_TYPE:"'VECTORS'",CENTER:"'500@10'",START_TIME:"'"+date(start)+"'",STOP_TIME:"'"+date(end)+"'",STEP_SIZE:"'1 d'",VEC_TABLE:"'2'",OUT_UNITS:"'AU-D'",REF_PLANE:"'ECLIPTIC'",REF_SYSTEM:"'J2000'"};for(const[k,v]of Object.entries(p))u.searchParams.set(k,v);const r=await fetch(u,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(20000)});if(!r.ok)throw new Error("JPL Horizons HTTP "+r.status);const d=await r.json();if(d.error)throw new Error(d.error);const fetchedAt=new Date().toISOString();return json(res,200,withAstronomyContract({body,bodyId:BODIES[body],center:"Sun (500@10)",referenceFrame:"Ecliptic J2000",units:"AU and AU/day",start:date(start),stop:date(end),fetchedAt,source:"JPL Horizons API",sourceUrl:"https://ssd.jpl.nasa.gov/doc/horizons.html",result:d.result||"",signature:d.signature||null},{provider:"NASA/JPL Horizons",temporalBasis:"computed ephemeris vectors at requested epochs",epoch:{start:date(start),stop:date(end),step:"1 day"},coordinateFrame:"Ecliptic J2000, heliocentric centre 500@10",units:{position:"AU",velocity:"AU/day"},uncertainty:"This vector response does not include a covariance/uncertainty estimate.",limitations:["Vectors are computed for the request window and should not be treated as a static catalogue position.","The current interface displays provider output separately from the illustrative 3D scene."]}),"s-maxage=3600, stale-while-revalidate=7200");}

const SKY_BODIES={sun:"10",moon:"301",mercury:"199",venus:"299",mars:"499",jupiter:"599",saturn:"699",uranus:"799",neptune:"899"};
async function sky(req,res){
  const body=String(req.query?.body||"").toLowerCase();
  if(!SKY_BODIES[body])return json(res,400,{error:"Unsupported sky target"});
  const lat=Number(req.query?.lat),lon=Number(req.query?.lon),alt=Number(req.query?.alt||0);
  if(!Number.isFinite(lat)||lat < -90||lat>90||!Number.isFinite(lon)||lon < -180||lon>180||!Number.isFinite(alt)||alt < -0.5||alt>10)return json(res,400,{error:"Valid latitude, longitude and altitude (km) are required."});
  const start=new Date(),stop=new Date(start.getTime()+24*3600000);
  const stamp=d=>d.toISOString().slice(0,16).replace("T"," ");
  const u=new URL("https://ssd.jpl.nasa.gov/api/horizons.api");
  const params={format:"json",COMMAND:"'"+SKY_BODIES[body]+"'",OBJ_DATA:"'NO'",MAKE_EPHEM:"'YES'",EPHEM_TYPE:"'OBSERVER'",CENTER:"'coord@399'",COORD_TYPE:"'GEODETIC'",SITE_COORD:"'"+lon.toFixed(6)+","+lat.toFixed(6)+","+alt.toFixed(3)+"'",START_TIME:"'"+stamp(start)+"'",STOP_TIME:"'"+stamp(stop)+"'",STEP_SIZE:"'1 h'",QUANTITIES:"'4,9,20,23,24,29'",ANG_FORMAT:"'DEG'",APPARENT:"'REFRACTED'",CAL_FORMAT:"'BOTH'",TIME_DIGITS:"'MINUTES'"};
  for(const[k,v]of Object.entries(params))u.searchParams.set(k,v);
  const r=await fetch(u,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw new Error("JPL Horizons observer query HTTP "+r.status);
  const d=await r.json();if(d.error)throw new Error(d.error);
  const textResult=String(d.result||"");const marker=String.fromCharCode(36,36);const block=textResult.split(marker+"SOE")[1]?.split(marker+"EOE")[0];
  if(!block)throw new Error("JPL Horizons returned no observer ephemeris rows.");
  const rows=block.split(/\r?\n/).map(line=>{
    const m=line.match(/^\s*(\d{4}-[A-Za-z]{3}-\d{2})\s+(\d{2}:\d{2})\s+([\d.]+)\s+(?:\S+\s+)?([-+]?\d+(?:\.\d+)?)\s+([-+]?\d+(?:\.\d+)?)/);
    if(!m)return null;
    return {utc:m[1]+" "+m[2],jd:Number(m[3]),azimuthDeg:Number(m[4]),altitudeDeg:Number(m[5])};
  }).filter(Boolean);
  if(!rows.length)throw new Error("Could not parse JPL azimuth/elevation output.");
  const fetchedAt=new Date().toISOString();
  return json(res,200,withAstronomyContract({body,bodyId:SKY_BODIES[body],observer:{latitude:lat,longitudeEast:lon,altitudeKm:alt},rows,count:rows.length,fetchedAt,source:"NASA/JPL Horizons observer ephemeris",sourceUrl:"https://ssd.jpl.nasa.gov/doc/horizons.html"},{provider:"NASA/JPL Horizons",temporalBasis:"topocentric apparent observer ephemeris, hourly samples for the next 24 hours",coordinateFrame:"local horizon; azimuth measured from north through east",units:{azimuthDeg:"degrees",altitudeDeg:"degrees"},uncertainty:"Geometric ephemeris output; local atmospheric conditions are not modelled beyond the requested standard refraction setting.",limitations:["Altitude and azimuth describe geometric/apparent sky position, not guaranteed naked-eye visibility.","Cloud cover, haze, terrain, buildings and light pollution are not included.","Hourly sampling can miss short observing windows or events between samples."]}),"s-maxage=300, stale-while-revalidate=600");
}



async function smallBodyVectors(req,res){
  const spkid=String(req.query?.spkid||"").trim();
  if(!/^\d{6,10}$/.test(spkid))return json(res,400,{error:"A valid JPL small-body SPK ID is required."});
  const start=new Date();
  start.setUTCSeconds(0,0);
  const stop=new Date(start.getTime()+24*3600000);
  const stamp=d=>d.toISOString().slice(0,16).replace("T"," ");
  const u=new URL("https://ssd.jpl.nasa.gov/api/horizons.api");
  const params={format:"json",COMMAND:"'DES="+spkid+";'",OBJ_DATA:"'YES'",MAKE_EPHEM:"'YES'",EPHEM_TYPE:"'VECTORS'",CENTER:"'500@10'",START_TIME:"'"+stamp(start)+"'",STOP_TIME:"'"+stamp(stop)+"'",STEP_SIZE:"'1 h'",VEC_TABLE:"'2'",CSV_FORMAT:"'YES'",OUT_UNITS:"'AU-D'",REF_PLANE:"'ECLIPTIC'",REF_SYSTEM:"'J2000'"};
  for(const[k,v]of Object.entries(params))u.searchParams.set(k,v);
  const r=await fetch(u,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(25000)});
  if(!r.ok)throw new Error("JPL Horizons small-body vectors HTTP "+r.status);
  const d=await r.json();
  if(d.error)throw new Error(d.error);
  const result=String(d.result||"");
  const marker=String.fromCharCode(36,36);
  const block=result.split(marker+"SOE")[1]?.split(marker+"EOE")[0];
  if(!block)throw new Error("JPL Horizons returned no vector rows for this object.");
  const rows=block.split(/\r?\n/).map(line=>{
    const m=line.match(/^\s*([0-9.]+)\s*=\s*(.+?),\s*([-+0-9.Ee]+),\s*([-+0-9.Ee]+),\s*([-+0-9.Ee]+),\s*([-+0-9.Ee]+),\s*([-+0-9.Ee]+),\s*([-+0-9.Ee]+)/);
    if(!m)return null;
    return {jdTdb:Number(m[1]),dateTdb:m[2].trim(),xAU:Number(m[3]),yAU:Number(m[4]),zAU:Number(m[5]),vxAUPerDay:Number(m[6]),vyAUPerDay:Number(m[7]),vzAUPerDay:Number(m[8])};
  }).filter(row=>row&&[row.jdTdb,row.xAU,row.yAU,row.zAU,row.vxAUPerDay,row.vyAUPerDay,row.vzAUPerDay].every(Number.isFinite));
  if(!rows.length)throw new Error("JPL Horizons vector rows could not be parsed.");
  const fetchedAt=new Date().toISOString();
  return json(res,200,withAstronomyContract({spkid,center:"Sun (500@10)",referenceFrame:"Ecliptic J2000",rows,count:rows.length,fetchedAt,source:"NASA/JPL Horizons API",sourceUrl:"https://ssd.jpl.nasa.gov/doc/horizons.html"},{provider:"NASA/JPL Horizons",temporalBasis:"computed heliocentric Cartesian state vectors at hourly epochs for the next 24 hours",epoch:{start:stamp(start)+" UTC",stop:stamp(stop)+" UTC",step:"1 hour"},coordinateFrame:"Ecliptic J2000, heliocentric centre 500@10",units:{position:"AU",velocity:"AU/day"},uncertainty:"The response does not include a covariance matrix or formal uncertainty estimate.",limitations:["Positions are computed from the current JPL trajectory solution and may be revised as observations are added.","The 3D display uses a visual scale and is not a scale model of the Solar System."]}),"s-maxage=900, stale-while-revalidate=1800");
}

async function skyCalendar(req,res){
  const year=Number(req.query?.year);
  if(!Number.isInteger(year)||year<1700||year>2100)return json(res,400,{error:"Choose a year from 1700 through 2100."});
  const base="https://aa.usno.navy.mil/api/";
  const requests=[fetch(base+"seasons?year="+year,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)}),fetch(base+"moon/phases/year?year="+year,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)})];
  if(year>=1800&&year<=2050)requests.push(fetch(base+"eclipses/solar/year?year="+year,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)}));
  const responses=await Promise.all(requests);
  const payloads=await Promise.all(responses.map(async r=>{if(!r.ok)throw new Error("USNO astronomy calendar HTTP "+r.status);return r.json();}));
  for(const p of payloads)if(p.error)throw new Error(p.error);
  const fetchedAt=new Date().toISOString();
  return json(res,200,withAstronomyContract({year,seasons:payloads[0].data||[],moonPhases:payloads[1].phasedata||[],solarEclipses:payloads[2]?.eclipses_in_year||[],eclipseCoverage:year>=1800&&year<=2050?"available":"outside USNO solar-eclipse listing range",fetchedAt,source:"U.S. Naval Observatory Astronomical Applications API",sourceUrl:"https://aa.usno.navy.mil/data/api"},{provider:"U.S. Naval Observatory Astronomical Applications Department",temporalBasis:"year-specific computed astronomical events",units:{time:"UTC",coordinates:"not applicable"},uncertainty:"USNO computed event times; meteor-shower windows are separately labelled as recurring reference intervals in the client.",limitations:["USNO seasons and lunar phases are available for 1700–2100.","USNO solar eclipse year listings are available for 1800–2050.","A solar eclipse in the global catalogue does not imply visibility from every location."]}),"s-maxage=86400, stale-while-revalidate=604800");
}

export default async function handler(req,res){if(req.method!=="GET"){res.setHeader("Allow","GET");return json(res,405,{error:"Method not allowed"});}const resource=String(req.query?.resource||"");try{if(resource==="comets")return await comet(req,res);if(resource==="fireballs")return await fireballs(req,res);if(resource==="meteorites")return await meteorites(req,res);if(resource==="ephemeris")return await ephemeris(req,res);if(resource==="sky")return await sky(req,res);if(resource==="calendar")return await skyCalendar(req,res);if(resource==="smallbody-vectors")return await smallBodyVectors(req,res);return json(res,404,{error:"Unknown space data resource"});}catch(e){console.error("Space data API ["+resource+"]:",e.message);return json(res,502,{error:e.message||"Space data source unavailable"});}}
