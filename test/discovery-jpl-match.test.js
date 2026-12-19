import test from "node:test";
import assert from "node:assert/strict";
import {parseJplRaHours,parseJplDecDegrees,angularSeparationArcsec,provisionalMatchToleranceArcsec,rankPredictedMatches} from "../lib/discovery-jpl-match.js";

test("JPL sexagesimal RA and Dec parse to degrees",()=>{
  assert.ok(Math.abs(parseJplRaHours("12:00:00")-180)<1e-10);
  assert.ok(Math.abs(parseJplDecDegrees("-01 30'00.0\"")+1.5)<1e-10);
  assert.ok(Math.abs(parseJplDecDegrees(" +10 15'30.0\"")-10.2583333333)<1e-8);
});
test("angular separation handles RA wrap-around",()=>{
  assert.ok(Math.abs(angularSeparationArcsec(359.999,0,0.001,0)-7.2)<0.01);
  assert.ok(angularSeparationArcsec(10,20,10,20)<1e-5);
});
test("provisional matching uses a bounded tolerance and never confirms identity",()=>{
  assert.equal(provisionalMatchToleranceArcsec(null),10);
  assert.equal(provisionalMatchToleranceArcsec(0.5),5);
  assert.equal(provisionalMatchToleranceArcsec(100),60);
  const result=rankPredictedMatches({raDeg:180,decDeg:0,uncertaintyArcsec:1,objects:[
    {designation:"near",ra:"12:00:00.2",dec:"+00 00'00.0\""},
    {designation:"far",ra:"12:00:05.0",dec:"+00 00'00.0\""}
  ]});
  assert.equal(result.matches[0].designation,"near");
  assert.equal(result.matches[0].provisionalStatus,"possible_match");
  assert.equal(result.matches[1].provisionalStatus,"unreviewed");
  assert.ok(result.matches.every(x=>x.provisionalStatus!=="confirmed_match"));
});
test("malformed and out-of-range catalogue coordinates are rejected",()=>{
  assert.throws(()=>parseJplRaHours("99:00:00"));
  assert.throws(()=>parseJplDecDegrees("-91 00'00\""));
  assert.throws(()=>parseJplRaHours("not-ra"));
});
