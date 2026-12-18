import test from "node:test";
import assert from "node:assert/strict";
import {isValidSmallBodySpkId,parseHorizonsVectorRows} from "../lib/horizons-vectors.js";

test("accepts numeric JPL small-body SPK identifiers",()=>{
  assert.equal(isValidSmallBodySpkId("2000001"),true);
  assert.equal(isValidSmallBodySpkId("2101955"),true);
  assert.equal(isValidSmallBodySpkId("20099942"),true);
});
test("rejects malformed SPK identifiers",()=>{
  for(const value of ["","123","2000abc","2000001;DROP","123456789012",null])assert.equal(isValidSmallBodySpkId(value),false);
});
test("parses CSV state vectors between Horizons markers",()=>{
  const source="header\\n$$SOE\\n2461397.125000000, A.D. 2026-Dec-18 15:00:00.0000, 1.25E+00, -2.5E-01, 3.0E-02, 1.0E-03, 2.0E-03, -3.0E-03,\\n$$EOE\\nfooter";
  const rows=parseHorizonsVectorRows(source);
  assert.equal(rows.length,1);
  assert.equal(rows[0].dateTdb,"2026-Dec-18 15:00:00.0000");
  assert.deepEqual([rows[0].xAU,rows[0].yAU,rows[0].zAU],[1.25,-.25,.03]);
  assert.deepEqual([rows[0].vxAUPerDay,rows[0].vyAUPerDay,rows[0].vzAUPerDay],[.001,.002,-.003]);
});
test("rejects responses without valid vector rows",()=>{
  assert.throws(()=>parseHorizonsVectorRows("No ephemeris here"),/missing its ephemeris data block/);
  assert.throws(()=>parseHorizonsVectorRows("$$SOE\\nnot,a,vector\\n$$EOE"),/could not be parsed/);
});
