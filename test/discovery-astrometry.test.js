import test from "node:test";
import assert from "node:assert/strict";
import { pixelToSky, validateTANWcs } from "../lib/discovery-astrometry.js";
import { buildAdesReviewPsv } from "../src/discovery-ades.js";
import { angularTrackMetrics, fitLinearApparentMotion } from "../src/discovery-track.js";

const baseWcs={
  CTYPE1:"RA---TAN",CTYPE2:"DEC--TAN",CRPIX1:10.5,CRPIX2:20.5,
  CRVAL1:180,CRVAL2:0,CD1_1:-1/3600,CD1_2:0,CD2_1:0,CD2_2:1/3600,
  RADESYS:"ICRS"
};

test("TAN WCS maps the reference pixel to the reference sky coordinate",()=>{
  const result=pixelToSky(baseWcs,9.5,19.5);
  assert.ok(Math.abs(result.raDeg-180)<1e-10);
  assert.ok(Math.abs(result.decDeg)<1e-10);
  assert.equal(result.coordinateFrame,"ICRS");
  assert.ok(Math.abs(result.pixelScaleArcsec-1)<1e-8);
});

test("TAN WCS handles one-arcsecond pixel offsets",()=>{
  const result=pixelToSky(baseWcs,10.5,20.5);
  assert.ok(Math.abs(result.raDeg-(180-1/3600))<1e-7);
  assert.ok(Math.abs(result.decDeg-1/3600)<1e-7);
});

test("TAN-SIP applies polynomial distortion before the sky projection",()=>{
  const cards={...baseWcs,CTYPE1:"RA---TAN-SIP",CTYPE2:"DEC--TAN-SIP",A_ORDER:2,B_ORDER:2,A_2_0:0.001,B_0_2:0.001};
  assert.equal(validateTANWcs(cards).sip,true);
  const result=pixelToSky(cards,10.5,20.5);
  assert.ok(result.raDeg<180);
  assert.ok(result.decDeg>0);
});

test("unsupported projections are rejected instead of returning fabricated coordinates",()=>{
  assert.throws(()=>pixelToSky({...baseWcs,CTYPE1:"RA---AIT"},10,20),/TAN or TAN-SIP/);
});

test("ADES PSV review export preserves observation time and celestial coordinate formatting",()=>{
  const psv=buildAdesReviewPsv(
    [{candidate_id:"c1",observed_at:"2026-12-18T10:20:30.000Z",ra_deg:180,dec_deg:-1.5,magnitude:18.2,photometric_band:"R"}],
    [{id:"c1",provisional_name:"Candidate-A"}],
    "XXX",
    "Gaia DR3"
  );
  assert.match(psv,/^# version=2022/m);
  assert.match(psv,/permID\|provID\|trkSub\|mode\|stn\|obsTime\|ra\|dec/);
  assert.match(psv,/\|Candidate-A\|\|CCD\|XXX\|2026-12-18T10:20:30\.000\|12:00:00\.000\|-01 30 00\.00\|Gaia DR3\|18\.20\|R/);
  assert.match(psv,/NOT MPC-validated or submitted/);
});

test("multi-exposure motion handles RA wrap-around and reports angular rate",()=>{
  const result=angularTrackMetrics([
    {id:"a",observed_at:"2026-12-18T10:00:00.000Z",ra_deg:359.999,dec_deg:0,positional_uncertainty_arcsec:0.5},
    {id:"b",observed_at:"2026-12-18T10:01:00.000Z",ra_deg:0.001,dec_deg:0,positional_uncertainty_arcsec:0.5}
  ]);
  assert.equal(result.observationCount,2);
  assert.equal(result.pairs.length,1);
  assert.ok(Math.abs(result.pairs[0].separationArcsec-7.2)<0.01);
  assert.ok(Math.abs(result.pairs[0].rateArcsecPerMinute-7.2)<0.01);
  assert.ok(Math.abs(result.pairs[0].positionAngleDeg-90)<0.01);
  assert.ok(Math.abs(result.pairs[0].combinedCentroidUncertaintyArcsec-Math.sqrt(0.5))<1e-10);
});

test("multi-exposure motion excludes null coordinates and duplicate timestamps",()=>{
  const result=angularTrackMetrics([
    {observed_at:"2026-12-18T10:00:00.000Z",ra_deg:null,dec_deg:0},
    {observed_at:"2026-12-18T10:00:00.000Z",ra_deg:10,dec_deg:0},
    {observed_at:"2026-12-18T10:00:00.000Z",ra_deg:11,dec_deg:0},
    {observed_at:"2026-12-18T10:02:00.000Z",ra_deg:10.001,dec_deg:0}
  ]);
  assert.equal(result.observationCount,3);
  assert.equal(result.pairs.length,1);
  assert.ok(result.pairs[0].rateArcsecPerMinute>0);
});

test("linear apparent-motion fit estimates a constant tangent-plane rate and residuals",()=>{
  const observations=[
    {observed_at:"2026-12-18T10:00:00.000Z",ra_deg:180,dec_deg:0,positional_uncertainty_arcsec:1},
    {observed_at:"2026-12-18T10:01:00.000Z",ra_deg:180+2/3600,dec_deg:1/3600,positional_uncertainty_arcsec:1},
    {observed_at:"2026-12-18T10:02:00.000Z",ra_deg:180+4/3600,dec_deg:2/3600,positional_uncertainty_arcsec:1}
  ];
  const fit=fitLinearApparentMotion(observations);
  assert.equal(fit.status,"preliminary_linear_fit");
  assert.equal(fit.count,3);
  assert.ok(Math.abs(fit.eastRateArcsecPerMinute-2)<1e-5);
  assert.ok(Math.abs(fit.northRateArcsecPerMinute-1)<1e-5);
  assert.ok(fit.rmsResidualArcsec<1e-5);
  assert.match(fit.caveat,/not a Keplerian orbit/);
});
test("linear apparent-motion fit refuses fewer than three observations",()=>{
  assert.equal(fitLinearApparentMotion([{observed_at:"2026-12-18T10:00:00Z",ra_deg:1,dec_deg:2}]).status,"insufficient_observations");
});

test("linear apparent-motion fit requires three distinct observation times",()=>{
  const rows=[
    {observed_at:"2026-12-18T10:00:00.000Z",ra_deg:10,dec_deg:0},
    {observed_at:"2026-12-18T10:00:00.000Z",ra_deg:10.0001,dec_deg:0},
    {observed_at:"2026-12-18T10:00:00.000Z",ra_deg:10.0002,dec_deg:0}
  ];
  assert.equal(fitLinearApparentMotion(rows).status,"insufficient_time_baseline");
});

test("motion metrics preserve missing centroid uncertainty as unknown",()=>{
  const result=angularTrackMetrics([
    {observed_at:"2026-12-18T10:00:00.000Z",ra_deg:10,dec_deg:0,positional_uncertainty_arcsec:null},
    {observed_at:"2026-12-18T10:01:00.000Z",ra_deg:10.001,dec_deg:0,positional_uncertainty_arcsec:0.5}
  ]);
  assert.equal(result.pairs[0].combinedCentroidUncertaintyArcsec,null);
  assert.equal(result.pairs[0].signalToUncertainty,null);
});
test("gnomonic motion fit rejects coordinates outside the reference tangent hemisphere",()=>{
  const result=fitLinearApparentMotion([
    {observed_at:"2026-12-18T10:00:00.000Z",ra_deg:0,dec_deg:0},
    {observed_at:"2026-12-18T10:01:00.000Z",ra_deg:180,dec_deg:0},
    {observed_at:"2026-12-18T10:02:00.000Z",ra_deg:181,dec_deg:0}
  ]);
  assert.equal(result.status,"outside_tangent_hemisphere");
});
test("motion metrics reject out-of-range celestial coordinates",()=>{
  const result=angularTrackMetrics([
    {observed_at:"2026-12-18T10:00:00.000Z",ra_deg:361,dec_deg:0},
    {observed_at:"2026-12-18T10:01:00.000Z",ra_deg:10,dec_deg:0}
  ]);
  assert.equal(result.observationCount,1);
  assert.equal(result.pairs.length,0);
});

test("multi-exposure angular separation retains sub-arcsecond precision",()=>{
  const delta=0.001/3600;
  const result=angularTrackMetrics([
    {observed_at:"2026-12-18T10:00:00.000Z",ra_deg:180,dec_deg:0},
    {observed_at:"2026-12-18T10:01:00.000Z",ra_deg:180+delta,dec_deg:0}
  ]);
  assert.ok(Math.abs(result.pairs[0].separationArcsec-0.001)<1e-7);
});
