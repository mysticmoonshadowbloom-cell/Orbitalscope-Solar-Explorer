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

export function fitLinearApparentMotion(observations){
  const rows=(observations||[])
    .filter(o=>o.ra_deg!==null&&o.ra_deg!==undefined&&o.dec_deg!==null&&o.dec_deg!==undefined&&Number.isFinite(Number(o.ra_deg))&&Number(o.ra_deg)>=0&&Number(o.ra_deg)<360&&Number.isFinite(Number(o.dec_deg))&&Number(o.dec_deg)>=-90&&Number(o.dec_deg)<=90&&Number.isFinite(Date.parse(o.observed_at)))
    .slice().sort((a,b)=>Date.parse(a.observed_at)-Date.parse(b.observed_at));
  if(rows.length<3)return {status:"insufficient_observations",count:rows.length,required:3};
  if(new Set(rows.map(o=>Date.parse(o.observed_at))).size<3)return {status:"insufficient_time_baseline",count:rows.length,uniqueTimes:new Set(rows.map(o=>Date.parse(o.observed_at))).size,requiredUniqueTimes:3};
  const reference=rows[0],ra0=rad(Number(reference.ra_deg)),dec0=rad(Number(reference.dec_deg));
  const t0=Date.parse(reference.observed_at);
  const points=rows.map(o=>{
    const ra=rad(Number(o.ra_deg)),dec=rad(Number(o.dec_deg));
    const dra=((ra-ra0+Math.PI*3)%(2*Math.PI))-Math.PI;
    const x=deg(dra*Math.cos(dec0))*3600;
    const y=deg(dec-dec0)*3600;
    const t=(Date.parse(o.observed_at)-t0)/60000;
    const uncertainty=o.positional_uncertainty_arcsec==null?null:Number(o.positional_uncertainty_arcsec);
    return {x,y,t,weight:uncertainty!=null&&Number.isFinite(uncertainty)&&uncertainty>0?1/(uncertainty*uncertainty):1};
  });
  const fitAxis=key=>{
    const sw=points.reduce((s,p)=>s+p.weight,0);
    const st=points.reduce((s,p)=>s+p.weight*p.t,0);
    const sy=points.reduce((s,p)=>s+p.weight*p[key],0);
    const stt=points.reduce((s,p)=>s+p.weight*p.t*p.t,0);
    const sty=points.reduce((s,p)=>s+p.weight*p.t*p[key],0);
    const den=sw*stt-st*st;
    if(Math.abs(den)<1e-12)throw new Error("Observation times do not provide a usable time baseline.");
    const slope=(sw*sty-st*sy)/den;
    const intercept=(sy-slope*st)/sw;
    return {slope,intercept};
  };
  const fx=fitAxis("x"),fy=fitAxis("y");
  const residuals=points.map(p=>Math.hypot(p.x-(fx.intercept+fx.slope*p.t),p.y-(fy.intercept+fy.slope*p.t)));
  const rmsArcsec=Math.sqrt(residuals.reduce((sum,v)=>sum+v*v,0)/residuals.length);
  const rate=Math.hypot(fx.slope,fy.slope);
  const positionAngleDeg=(Math.atan2(fx.slope,fy.slope)*180/Math.PI+360)%360;
  return {
    status:"preliminary_linear_fit",count:rows.length,
    baselineMinutes:points[points.length-1].t,
    eastRateArcsecPerMinute:fx.slope,northRateArcsecPerMinute:fy.slope,
    angularRateArcsecPerMinute:rate,positionAngleDeg,rmsResidualArcsec:rmsArcsec,
    residualsArcsec:residuals,
    caveat:"Weighted linear tangent-plane fit only. It is not a Keplerian orbit, does not model parallax, topocentric observer motion, light time, gravitational perturbations or acceleration, and is not suitable for MPC submission."
  };
}
