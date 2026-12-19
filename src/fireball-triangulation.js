const WGS84_A=6378137;
const WGS84_F=1/298.257223563;
const WGS84_E2=WGS84_F*(2-WGS84_F);
const rad=v=>v*Math.PI/180;
const deg=v=>v*180/Math.PI;

function geodeticToEcef(latDeg,lonDeg,heightM=0){
  const lat=rad(latDeg),lon=rad(lonDeg),sinLat=Math.sin(lat),cosLat=Math.cos(lat);
  const n=WGS84_A/Math.sqrt(1-WGS84_E2*sinLat*sinLat);
  return [(n+heightM)*cosLat*Math.cos(lon),(n+heightM)*cosLat*Math.sin(lon),(n*(1-WGS84_E2)+heightM)*sinLat];
}
function ecefToGeodetic([x,y,z]){
  const lon=Math.atan2(y,x),p=Math.hypot(x,y);
  let lat=Math.atan2(z,p*(1-WGS84_E2)),height=0;
  for(let i=0;i<12;i++){
    const s=Math.sin(lat),n=WGS84_A/Math.sqrt(1-WGS84_E2*s*s);
    height=p/Math.max(1e-15,Math.cos(lat))-n;
    const next=Math.atan2(z,p*(1-WGS84_E2*n/(n+height)));
    if(Math.abs(next-lat)<1e-13){lat=next;break;}lat=next;
  }
  return {latitude:deg(lat),longitude:((deg(lon)+540)%360)-180,altitudeM:height};
}
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}
function norm(a){return Math.hypot(...a)}
function solve3(a,b){
  const m=a.map((row,i)=>[...row,b[i]]);
  for(let c=0;c<3;c++){
    let pivot=c;for(let r=c+1;r<3;r++)if(Math.abs(m[r][c])>Math.abs(m[pivot][c]))pivot=r;
    if(Math.abs(m[pivot][c])<1e-12)return null;
    [m[c],m[pivot]]=[m[pivot],m[c]];
    const q=m[c][c];for(let j=c;j<4;j++)m[c][j]/=q;
    for(let r=0;r<3;r++)if(r!==c){const f=m[r][c];for(let j=c;j<4;j++)m[r][j]-=f*m[c][j];}
  }
  return m.map(row=>row[3]);
}
function makeRay(o){
  const lat=rad(Number(o.lat)),lon=rad(Number(o.lon)),az=rad(Number(o.azimuth)),el=rad(Number(o.elevation));
  const east=[-Math.sin(lon),Math.cos(lon),0];
  const north=[-Math.sin(lat)*Math.cos(lon),-Math.sin(lat)*Math.sin(lon),Math.cos(lat)];
  const up=[Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat)];
  const ce=Math.cos(el),d=[
    east[0]*ce*Math.sin(az)+north[0]*ce*Math.cos(az)+up[0]*Math.sin(el),
    east[1]*ce*Math.sin(az)+north[1]*ce*Math.cos(az)+up[1]*Math.sin(el),
    east[2]*ce*Math.sin(az)+north[2]*ce*Math.cos(az)+up[2]*Math.sin(el)
  ];
  const origin=geodeticToEcef(Number(o.lat),Number(o.lon),Number(o.stationAltitudeM));
  const length=norm(d);
  return {origin,direction:d.map(v=>v/length),time:Date.parse(o.time)};
}

/**
 * Intersects synchronized observer sightlines in ECEF using the least-squares
 * closest-point solution for 3-D lines. This estimates one atmospheric point,
 * not a meteor trajectory or a ground fall location.
 */
export function triangulateFireballPoint(observations,options={}){
  const maxTimeDifferenceSeconds=options.maxTimeDifferenceSeconds??1;
  const minCrossingAngleDeg=options.minCrossingAngleDeg??2;
  const hasNumericValue=value=>value!==null&&value!==undefined&&!(typeof value==="string"&&value.trim()==="")&&Number.isFinite(Number(value));
  const validRows=(observations||[]).filter(o=>
    hasNumericValue(o.lat)&&Math.abs(Number(o.lat))<=90&&
    hasNumericValue(o.lon)&&Math.abs(Number(o.lon))<=180&&
    hasNumericValue(o.stationAltitudeM)&&Number(o.stationAltitudeM)>=-500&&Number(o.stationAltitudeM)<=9000&&
    hasNumericValue(o.azimuth)&&Number(o.azimuth)>=0&&Number(o.azimuth)<360&&
    hasNumericValue(o.elevation)&&Number(o.elevation)>0&&Number(o.elevation)<=90&&
    typeof o.time==="string"&&o.time.trim()!==""&&Number.isFinite(Date.parse(o.time))
  );
  // Multiple witnesses at one physical station do not create independent parallax.
  // Retain one measurement per station cluster (1 km separation threshold).
  const stationRows=[];
  for(const row of validRows){
    const distance=(a,b)=>{
      const p1=rad(Number(a.lat)),p2=rad(Number(b.lat)),dl=rad(Number(b.lon)-Number(a.lon));
      const dp=p2-p1,q=Math.sin(dp/2)**2+Math.cos(p1)*Math.cos(p2)*Math.sin(dl/2)**2;
      return 6371*2*Math.asin(Math.sqrt(Math.min(1,q)));
    };
    if(!stationRows.some(existing=>distance(existing,row)<1))stationRows.push(row);
  }
  const rows=stationRows;
  const ignoredDuplicateStations=validRows.length-rows.length;
  if(validRows.length<2)return {status:"insufficient_sightlines",required:2,usable:validRows.length,message:"At least two observations with valid time, observer coordinates, azimuth, elevation and station altitude are required."};
  if(rows.length<2)return {status:"insufficient_distinct_stations",required:2,usable:rows.length,ignoredDuplicateStations,message:"At least two distinct observer stations separated by 1 km or more are required. Multiple witnesses at one station do not provide independent triangulation geometry."};
  const times=rows.map(o=>Date.parse(o.time)),spread=(Math.max(...times)-Math.min(...times))/1000;
  if(spread>maxTimeDifferenceSeconds)return {status:"not_time_synchronized",timeSpreadSeconds:spread,allowedSeconds:maxTimeDifferenceSeconds,message:"Sightlines are not sufficiently synchronized to represent the same atmospheric point. Do not combine different moments of a moving fireball."};
  const rays=rows.map(makeRay);
  const stationBaselineM=Math.max(...rays.flatMap((a,i)=>rays.slice(i+1).map(b=>norm(a.origin.map((v,k)=>v-b.origin[k])))));
  if(stationBaselineM<1000)return {status:"insufficient_station_baseline",stationBaselineM,message:"Observer stations must be separated by at least 1 km for this screening calculation."};
  let maxAngle=0;
  for(let i=0;i<rays.length;i++)for(let j=i+1;j<rays.length;j++){
    const angle=deg(Math.acos(Math.max(-1,Math.min(1,dot(rays[i].direction,rays[j].direction)))));
    maxAngle=Math.max(maxAngle,Math.min(angle,180-angle));
  }
  if(maxAngle<minCrossingAngleDeg)return {status:"poor_intersection_geometry",crossingAngleDeg:maxAngle,requiredAngleDeg:minCrossingAngleDeg,message:"Sightlines are too nearly parallel. Obtain observations from better-separated viewing directions."};
  const A=[[0,0,0],[0,0,0],[0,0,0]],b=[0,0,0];
  for(const ray of rays){
    const d=ray.direction,p=ray.origin,proj=[
      [1-d[0]*d[0],-d[0]*d[1],-d[0]*d[2]],
      [-d[1]*d[0],1-d[1]*d[1],-d[1]*d[2]],
      [-d[2]*d[0],-d[2]*d[1],1-d[2]*d[2]]
    ];
    for(let i=0;i<3;i++){for(let j=0;j<3;j++)A[i][j]+=proj[i][j];for(let j=0;j<3;j++)b[i]+=proj[i][j]*p[j];}
  }
  const point=solve3(A,b);
  if(!point)return {status:"singular_geometry",message:"Sightline geometry is numerically singular."};
  const ranges=rays.map(r=>dot(point.map((v,i)=>v-r.origin[i]),r.direction));
  if(ranges.some(v=>v<=0))return {status:"behind_observer",message:"The least-squares intersection lies behind at least one observer's viewing direction."};
  const misses=rays.map((r,i)=>{const q=r.origin.map((v,k)=>v+r.direction[k]*ranges[i]);return norm(point.map((v,k)=>v-q[k]));});
  const rmsMissDistanceM=Math.sqrt(misses.reduce((s,v)=>s+v*v,0)/misses.length);
  const location=ecefToGeodetic(point);
  if(!Number.isFinite(location.altitudeM)||location.altitudeM<0||location.altitudeM>200000)
    return {status:"non_atmospheric_solution",location,rmsMissDistanceM,message:"The intersection is outside the 0–200 km screening altitude range; inspect inputs and calibration."};
  return {
    status:"preliminary_atmospheric_point",location,
    observerCount:rays.length,ignoredDuplicateStations,stationBaselineM,crossingAngleDeg:maxAngle,
    timeSpreadSeconds:spread,rmsMissDistanceM,
    rangesM:ranges,
    quality:rmsMissDistanceM<=1000&&maxAngle>=5?"usable_for_expert_review":"low_confidence_review_required",
    interpretation:"Preliminary triangulated atmospheric point from synchronized azimuth/elevation sightlines. It is not a 3-D trajectory, impact point, meteorite recovery coordinate or dark-flight prediction.",
    limitations:[
      "Assumes each observer measured the same point on the fireball at effectively the same time.",
      "Requires true-north azimuth, calibrated elevation, surveyed observer coordinates and station altitude.",
      "Does not account for angular measurement uncertainty, timing error, refraction, observer movement or camera calibration.",
      "RMS miss distance is a geometric consistency diagnostic, not a statistical confidence interval.",
      "A sequence of synchronized points is needed to estimate a trajectory; wind and fragment physics are needed for dark-flight modelling."
    ]
  };
}
