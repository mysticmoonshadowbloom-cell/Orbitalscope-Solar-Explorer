const finite=value=>value!==undefined&&value!==null&&String(value).trim()!==""&&Number.isFinite(Number(value));

export function isValidSmallBodySpkId(value){
  return /^\\d{6,10}$/.test(String(value??"").trim());
}

export function parseHorizonsVectorRows(result){
  const source=String(result||"");
  const marker=String.fromCharCode(36,36);
  const block=source.split(marker+"SOE")[1]?.split(marker+"EOE")[0];
  if(!block)throw new Error("JPL Horizons response is missing its ephemeris data block.");
  const rows=block.split(/\\r?\\n/).map(line=>{
    const columns=line.split(",").map(value=>value.trim());
    if(columns.length<8)return null;
    const [jdTdb,dateTdb,x,y,z,vx,vy,vz]=columns;
    if(![jdTdb,x,y,z,vx,vy,vz].every(finite))return null;
    return {jdTdb:Number(jdTdb),dateTdb:dateTdb.replace(/^A\\.D\\.\\s*/,""),xAU:Number(x),yAU:Number(y),zAU:Number(z),vxAUPerDay:Number(vx),vyAUPerDay:Number(vy),vzAUPerDay:Number(vz)};
  }).filter(Boolean);
  if(!rows.length)throw new Error("JPL Horizons vector rows could not be parsed.");
  return rows;
}
