import test from "node:test";
import assert from "node:assert/strict";
import { triangulateFireballPoint } from "./fireball-triangulation.js";

const A=6378137,F=1/298.257223563,E2=F*(2-F),rad=v=>v*Math.PI/180,deg=v=>v*180/Math.PI;
function ecef(latD,lonD,h=0){const lat=rad(latD),lon=rad(lonD),s=Math.sin(lat),n=A/Math.sqrt(1-E2*s*s);return [(n+h)*Math.cos(lat)*Math.cos(lon),(n+h)*Math.cos(lat)*Math.sin(lon),(n*(1-E2)+h)*s]}
function observation(station,target,time="2026-12-19T10:00:00.000Z"){
 const [x,y,z]=ecef(...station),[tx,ty,tz]=ecef(...target),dx=tx-x,dy=ty-y,dz=tz-z,lat=rad(station[0]),lon=rad(station[1]);
 const east=-Math.sin(lon)*dx+Math.cos(lon)*dy;
 const north=-Math.sin(lat)*Math.cos(lon)*dx-Math.sin(lat)*Math.sin(lon)*dy+Math.cos(lat)*dz;
 const up=Math.cos(lat)*Math.cos(lon)*dx+Math.cos(lat)*Math.sin(lon)*dy+Math.sin(lat)*dz;
 return {lat:station[0],lon:station[1],stationAltitudeM:station[2],azimuth:(deg(Math.atan2(east,north))+360)%360,elevation:deg(Math.atan2(up,Math.hypot(east,north))),time};
}
test("triangulates a synthetic synchronized atmospheric point",()=>{
 const target=[0,0,80000];
 const rows=[observation([0,-1,0],target),observation([0,1,0],target),observation([1,0,0],target)];
 const result=triangulateFireballPoint(rows);
 assert.equal(result.status,"preliminary_atmospheric_point");
 assert.ok(Math.abs(result.location.latitude)<0.02);
 assert.ok(Math.abs(result.location.longitude)<0.02);
 assert.ok(Math.abs(result.location.altitudeM-80000)<250);
 assert.ok(result.rmsMissDistanceM<10);
});
test("rejects unsynchronized witness measurements",()=>{
 const rows=[{lat:0,lon:-1,stationAltitudeM:0,azimuth:90,elevation:20,time:"2026-12-19T10:00:00Z"},{lat:0,lon:1,stationAltitudeM:0,azimuth:270,elevation:20,time:"2026-12-19T10:00:03Z"}];
 assert.equal(triangulateFireballPoint(rows).status,"not_time_synchronized");
});
test("rejects azimuth-only records",()=>{
 const rows=[{lat:0,lon:-1,stationAltitudeM:0,azimuth:90,time:"2026-12-19T10:00:00Z"},{lat:0,lon:1,stationAltitudeM:0,azimuth:270,time:"2026-12-19T10:00:00Z"}];
 assert.equal(triangulateFireballPoint(rows).status,"insufficient_sightlines");
});

test("rejects missing observer altitude instead of silently treating it as sea level",()=>{
 const target=[0,0,80000];
 const rows=[observation([0,-1,0],target),observation([0,1,0],target),observation([1,0,0],target)].map(row=>({...row,stationAltitudeM:null}));
 const result=triangulateFireballPoint(rows);
 assert.equal(result.status,"insufficient_sightlines");
 assert.equal(result.usable,0);
});
test("rejects blank coordinates instead of coercing them to zero",()=>{
 const target=[0,0,80000];
 const rows=[observation([0,-1,0],target),observation([0,1,0],target),observation([1,0,0],target)];
 rows[0].lat="";
 const result=triangulateFireballPoint(rows);
 assert.equal(result.status,"preliminary_atmospheric_point");
 assert.equal(result.observerCount,2);
});

test("does not treat multiple witnesses at one station as independent triangulation geometry",()=>{
 const sameStation=[
  {lat:10,lon:20,stationAltitudeM:100,azimuth:90,elevation:30,time:"2026-12-19T10:00:00Z"},
  {lat:10.0001,lon:20.0001,stationAltitudeM:100,azimuth:91,elevation:31,time:"2026-12-19T10:00:00Z"}
 ];
 const result=triangulateFireballPoint(sameStation);
 assert.equal(result.status,"insufficient_distinct_stations");
 assert.equal(result.usable,1);
 assert.equal(result.ignoredDuplicateStations,1);
});

test("does not treat multiple witnesses at one station as independent triangulation geometry",()=>{
 const sameStation=[
  {lat:10,lon:20,stationAltitudeM:100,azimuth:90,elevation:30,time:"2026-12-19T10:00:00Z"},
  {lat:10.0001,lon:20.0001,stationAltitudeM:100,azimuth:91,elevation:31,time:"2026-12-19T10:00:00Z"}
 ];
 const result=triangulateFireballPoint(sameStation);
 assert.equal(result.status,"insufficient_distinct_stations");
 assert.equal(result.usable,1);
 assert.equal(result.ignoredDuplicateStations,1);
});
