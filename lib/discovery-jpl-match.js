const rad=value=>value*Math.PI/180;
const deg=value=>value*180/Math.PI;

export function parseJplRaHours(value){
  const parts=String(value||"").trim().match(/^(\d{1,2})[: -](\d{1,2})[: -](\d{1,2}(?:\.\d+)?)$/);
  if(!parts)throw new Error("JPL returned an unrecognised RA sexagesimal value.");
  const h=Number(parts[1]),m=Number(parts[2]),s=Number(parts[3]);
  if(h>24||m>=60||s>=60||(h===24&&(m!==0||s!==0)))throw new Error("JPL returned an out-of-range RA value.");
  return ((h+m/60+s/3600)*15)%360;
}
export function parseJplDecDegrees(value){
  const parts=String(value||"").trim().match(/^([+-]?)(\d{1,2})[ :]+(\d{1,2})[' :]+(\d{1,2}(?:\.\d+)?)"?$/);
  if(!parts)throw new Error("JPL returned an unrecognised declination sexagesimal value.");
  const sign=parts[1]==="-"?-1:1,d=Number(parts[2]),m=Number(parts[3]),s=Number(parts[4]);
  if(d>90||m>=60||s>=60||(d===90&&(m!==0||s!==0)))throw new Error("JPL returned an out-of-range declination value.");
  return sign*(d+m/60+s/3600);
}
export function angularSeparationArcsec(ra1Deg,dec1Deg,ra2Deg,dec2Deg){
  const r1=rad(ra1Deg),r2=rad(ra2Deg),d1=rad(dec1Deg),d2=rad(dec2Deg);
  const dra=((r2-r1+3*Math.PI)%(2*Math.PI))-Math.PI;
  const sd=Math.sin((d2-d1)/2),sr=Math.sin(dra/2);
  const haversine=sd*sd+Math.cos(d1)*Math.cos(d2)*sr*sr;
  return deg(2*Math.atan2(Math.sqrt(Math.max(0,haversine)),Math.sqrt(Math.max(0,1-haversine))))*3600;
}
export function provisionalMatchToleranceArcsec(centroidUncertaintyArcsec){
  if(centroidUncertaintyArcsec==null||!Number.isFinite(Number(centroidUncertaintyArcsec)))return 10;
  return Math.min(60,Math.max(5,3*Number(centroidUncertaintyArcsec)));
}
export function rankPredictedMatches({raDeg,decDeg,uncertaintyArcsec,objects}){
  const toleranceArcsec=provisionalMatchToleranceArcsec(uncertaintyArcsec);
  return {
    toleranceArcsec,
    matches:(objects||[]).map(object=>{
      const predictedRaDeg=parseJplRaHours(object.ra);
      const predictedDecDeg=parseJplDecDegrees(object.dec);
      return {...object,predictedRaDeg,predictedDecDeg,
        separationArcsec:angularSeparationArcsec(raDeg,decDeg,predictedRaDeg,predictedDecDeg),
        provisionalStatus:"unreviewed"};
    }).sort((a,b)=>a.separationArcsec-b.separationArcsec)
      .map(object=>({...object,provisionalStatus:object.separationArcsec<=toleranceArcsec?"possible_match":"unreviewed"}))
  };
}
