const rad=value=>value*Math.PI/180;
const deg=value=>value*180/Math.PI;

export function angularTrackMetrics(observations){
  const rows=(observations||[])
    .filter(o=>o.ra_deg!==null&&o.ra_deg!==undefined&&o.dec_deg!==null&&o.dec_deg!==undefined&&Number.isFinite(Number(o.ra_deg))&&Number.isFinite(Number(o.dec_deg))&&Number.isFinite(Date.parse(o.observed_at)))
    .slice()
    .sort((a,b)=>Date.parse(a.observed_at)-Date.parse(b.observed_at));
  const pairs=[];
  for(let i=1;i<rows.length;i+=1){
    const a=rows[i-1],b=rows[i];
    const t1=Date.parse(a.observed_at),t2=Date.parse(b.observed_at);
    const dt=(t2-t1)/1000;
    if(dt<=0)continue;
    const ra1=rad(Number(a.ra_deg)),ra2=rad(Number(b.ra_deg));
    const dec1=rad(Number(a.dec_deg)),dec2=rad(Number(b.dec_deg));
    const dra=((ra2-ra1+Math.PI*3)%(2*Math.PI))-Math.PI;
    const cosSep=Math.sin(dec1)*Math.sin(dec2)+Math.cos(dec1)*Math.cos(dec2)*Math.cos(dra);
    const separation=deg(Math.acos(Math.max(-1,Math.min(1,cosSep))))*3600;
    const y=Math.sin(dra)*Math.cos(dec2);
    const x=Math.cos(dec1)*Math.sin(dec2)-Math.sin(dec1)*Math.cos(dec2)*Math.cos(dra);
    const positionAngle=(deg(Math.atan2(y,x))+360)%360;
    const uncertaintyA=Number(a.positional_uncertainty_arcsec);
    const uncertaintyB=Number(b.positional_uncertainty_arcsec);
    const combinedUncertainty=Number.isFinite(uncertaintyA)&&Number.isFinite(uncertaintyB)
      ?Math.hypot(uncertaintyA,uncertaintyB):null;
    pairs.push({
      from:a,to:b,elapsedSeconds:dt,separationArcsec:separation,
      rateArcsecPerMinute:separation/(dt/60),positionAngleDeg:positionAngle,
      combinedCentroidUncertaintyArcsec:combinedUncertainty,
      signalToUncertainty:combinedUncertainty>0?separation/combinedUncertainty:null
    });
  }
  return {observationCount:rows.length,pairs,baselineSeconds:rows.length>1?(Date.parse(rows.at(-1).observed_at)-Date.parse(rows[0].observed_at))/1000:0};
}
