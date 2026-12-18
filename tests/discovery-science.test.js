import test from "node:test";
import assert from "node:assert/strict";
import { parseFitsHeader, detectImageFormat, validateRasterSignature } from "../lib/discovery-image.js";
import { detectMovingSources } from "../src/discovery-science.js";

function fitsCard(key,value) {
  return (key.padEnd(8)+"= "+String(value).padEnd(70)).slice(0,80);
}
function validFits() {
  const cards=[fitsCard("SIMPLE","T"),fitsCard("BITPIX","8"),fitsCard("NAXIS","2"),fitsCard("NAXIS1","2"),fitsCard("NAXIS2","2"),"END".padEnd(80)];
  const header=cards.join("").padEnd(2880," ");
  return new TextEncoder().encode(header+"\x01\x02\x03\x04".padEnd(2880,"\0"));
}
test("validates a two-dimensional FITS primary image header",()=>{
  const bytes=validFits();
  const result=parseFitsHeader(bytes);
  assert.equal(result.valid,true);
  assert.equal(result.width,2);
  assert.equal(result.height,2);
  assert.equal(result.bitpix,8);
  assert.equal(result.expectedDataBytes,4);
});
test("rejects invalid FITS signatures and malformed dimensions",()=>{
  assert.throws(()=>parseFitsHeader(new TextEncoder().encode("not a FITS file".padEnd(2880," "))),/SIMPLE/);
});
test("detects supported image formats and checks raster signatures",()=>{
  assert.equal(detectImageFormat("night.fit","application/octet-stream"),"fits");
  assert.equal(detectImageFormat("frame.png","image/png"),"png");
  assert.equal(validateRasterSignature(new Uint8Array([137,80,78,71,13,10,26,10]),"png"),true);
  assert.equal(validateRasterSignature(new Uint8Array([0,1,2,3]),"png"),false);
});
function frame(x,y,time) {
  const width=32,height=32,data=new Uint8ClampedArray(width*height*4);
  for(let i=3;i<data.length;i+=4) data[i]=255;
  for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
    const i=((y+dy)*width+x+dx)*4;
    data[i]=data[i+1]=data[i+2]=255;
  }
  return {width,height,data,observedAt:time};
}
test("tracks a linearly moving point source across three registered frames",()=>{
  const result=detectMovingSources([
    frame(8,10,"2026-12-18T20:00:00Z"),
    frame(10,10,"2026-12-18T20:00:01Z"),
    frame(12,10,"2026-12-18T20:00:02Z")
  ]);
  assert.equal(result.candidates.length,1);
  assert.equal(result.candidates[0].displacementPixels,4);
  assert.equal(result.candidates[0].averageMotionPixelsPerSecond,2);
});
test("rejects non-increasing observation timestamps",()=>{
  assert.throws(()=>detectMovingSources([
    frame(8,10,"2026-12-18T20:00:02Z"),
    frame(10,10,"2026-12-18T20:00:01Z"),
    frame(12,10,"2026-12-18T20:00:03Z")
  ]),/increasing/);
});
