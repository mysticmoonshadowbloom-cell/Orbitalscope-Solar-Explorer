const pad=(value,width=2)=>String(value).padStart(width,"0");
const clean=value=>String(value??"").replace(/[|\\r\\n]/g," ").trim();

function formatRa(degrees){
  const hours=((degrees/15)%24+24)%24;
  const h=Math.floor(hours),minutes=(hours-h)*60,m=Math.floor(minutes),s=(minutes-m)*60;
  return pad(h)+":"+pad(m)+":"+s.toFixed(3).padStart(6,"0");
}
function formatDec(degrees){
  const sign=degrees<0?"-":"+";
  const absolute=Math.abs(degrees),d=Math.floor(absolute),minutes=(absolute-d)*60,m=Math.floor(minutes),s=(minutes-m)*60;
  return sign+pad(d)+" "+pad(m)+" "+s.toFixed(2).padStart(5,"0");
}
export function buildAdesReviewPsv(observations,candidates,stationCode="",astrometricCatalogue=""){
  const rows=(observations||[]).filter(o=>o.ra_deg!=null&&o.dec_deg!=null);
  if(!rows.length)throw new Error("No RA/Dec observations are available to export.");
  const header=["permID","provID","trkSub","mode","stn","obsTime","ra","dec","astCat","mag","band"].join("|");
  const records=rows.map(o=>{
    const candidate=(candidates||[]).find(c=>c.id===o.candidate_id);
    const time=new Date(o.observed_at);
    if(Number.isNaN(time.getTime()))throw new Error("An observation has an invalid timestamp.");
    return ["",clean(candidate?.provisional_name),"","CCD",clean(stationCode),time.toISOString().replace("Z",""),formatRa(Number(o.ra_deg)),formatDec(Number(o.dec_deg)),clean(astrometricCatalogue),o.magnitude==null?"":Number(o.magnitude).toFixed(2),clean(o.photometric_band)].join("|");
  });
  return "# version=2022\n# OrbitScope ADES PSV review draft\n# NOT MPC-validated or submitted. Verify observatory code, reference catalogue, time scale, astrometric quality and submission eligibility.\n"+header+"\n"+records.join("\n")+"\n";
}
