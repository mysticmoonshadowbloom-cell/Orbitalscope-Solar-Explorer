import { parseFitsHeader } from "./discovery-image.js";

const finite = value => Number.isFinite(Number(value));
const radians = degrees => degrees * Math.PI / 180;
const degrees = radiansValue => radiansValue * 180 / Math.PI;

function polynomial(cards, prefix, u, v) {
  const order = Number(cards[prefix + "_ORDER"] || 0);
  if (!order) return 0;
  if (!Number.isInteger(order) || order < 2 || order > 9) throw new Error("Unsupported SIP distortion polynomial order.");
  let sum = 0;
  for (let i = 0; i <= order; i += 1) {
    for (let j = 0; j <= order - i; j += 1) {
      const coefficient = Number(cards[prefix + "_" + i + "_" + j] ?? 0);
      if (coefficient) sum += coefficient * (u ** i) * (v ** j);
    }
  }
  return sum;
}

export function validateTANWcs(cards) {
  if (!cards || !String(cards.CTYPE1 || "").startsWith("RA---TAN") ||
      !String(cards.CTYPE2 || "").startsWith("DEC--TAN")) {
    throw new Error("Only celestial RA/Dec TAN or TAN-SIP WCS solutions are currently supported.");
  }
  for (const key of ["CRPIX1","CRPIX2","CRVAL1","CRVAL2"]) {
    if (!finite(cards[key])) throw new Error("WCS header is missing " + key + ".");
  }
  const hasCd = ["CD1_1","CD1_2","CD2_1","CD2_2"].some(k => cards[k] !== undefined);
  const cd11 = hasCd ? Number(cards.CD1_1 || 0) : Number(cards.CDELT1) * Number(cards.PC1_1 ?? 1);
  const cd12 = hasCd ? Number(cards.CD1_2 || 0) : Number(cards.CDELT1) * Number(cards.PC1_2 ?? 0);
  const cd21 = hasCd ? Number(cards.CD2_1 || 0) : Number(cards.CDELT2) * Number(cards.PC2_1 ?? 0);
  const cd22 = hasCd ? Number(cards.CD2_2 || 0) : Number(cards.CDELT2) * Number(cards.PC2_2 ?? 1);
  if (![cd11,cd12,cd21,cd22].every(Number.isFinite) || Math.abs(cd11*cd22-cd12*cd21)<1e-18) {
    throw new Error("WCS pixel scale matrix is missing or singular.");
  }
  const sip = /-SIP$/.test(String(cards.CTYPE1)) || /-SIP$/.test(String(cards.CTYPE2));
  if (sip && (!cards.A_ORDER || !cards.B_ORDER)) throw new Error("TAN-SIP header is missing its A/B distortion coefficients.");
  return { cd11,cd12,cd21,cd22, sip, pixelScaleArcsec: Math.sqrt(Math.abs(cd11*cd22-cd12*cd21))*3600 };
}

export function pixelToSky(cards, x, y) {
  const matrix = validateTANWcs(cards);
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Pixel coordinates must be finite.");
  let u = x + 1 - Number(cards.CRPIX1);
  let v = y + 1 - Number(cards.CRPIX2);
  if (matrix.sip) {
    const rawU=u, rawV=v;
    u += polynomial(cards,"A",rawU,rawV);
    v += polynomial(cards,"B",rawU,rawV);
  }
  const xi = radians(matrix.cd11*u + matrix.cd12*v);
  const eta = radians(matrix.cd21*u + matrix.cd22*v);
  const ra0 = radians(Number(cards.CRVAL1));
  const dec0 = radians(Number(cards.CRVAL2));
  const denominator = Math.cos(dec0) - eta*Math.sin(dec0);
  const ra = ra0 + Math.atan2(xi,denominator);
  const dec = Math.atan2(Math.sin(dec0)+eta*Math.cos(dec0),Math.hypot(denominator,xi));
  return {
    raDeg: (degrees(ra)+360)%360,
    decDeg: degrees(dec),
    pixelScaleArcsec: matrix.pixelScaleArcsec,
    coordinateFrame: String(cards.RADESYS || cards.RADECSYS || "").toUpperCase().startsWith("FK5") ? "FK5" :
      String(cards.RADESYS || cards.RADECSYS || "").toUpperCase().startsWith("ICRS") ? "ICRS" : "unspecified",
    equinox: cards.EQUINOX == null ? null : String(cards.EQUINOX)
  };
}

export function decodeFitsImage(buffer, options = {}) {
  const bytes = new Uint8Array(buffer);
  const header = parseFitsHeader(bytes,{headerOnly:true,maxHeaderBytes:131072,includeCards:true});
  if (header.naxis !== 2) throw new Error("Only uncompressed two-dimensional primary FITS images are supported in this processing step.");
  const {width,height,bitpix,headerBytes,cards}=header;
  const count=width*height;
  const maxPixels=options.maxPixels ?? 16000000;
  if (!Number.isSafeInteger(count)||count>maxPixels) throw new Error("FITS image exceeds the 16-megapixel browser processing limit.");
  if (![8,16,32,-32,-64].includes(bitpix)) throw new Error("This processing step supports BITPIX 8, 16, 32, -32 and -64; 64-bit integer FITS must be converted first.");
  const bytesPerPixel=Math.abs(bitpix)/8;
  if (headerBytes+count*bytesPerPixel>bytes.byteLength) throw new Error("FITS image pixel data is truncated.");
  const view=new DataView(buffer,headerBytes,count*bytesPerPixel);
  const scale=Number(cards.BSCALE ?? 1),zero=Number(cards.BZERO ?? 0);
  if (!Number.isFinite(scale)||!Number.isFinite(zero)) throw new Error("Invalid FITS BSCALE/BZERO values.");
  const pixels=new Float32Array(count);
  for(let i=0;i<count;i+=1){
    const offset=i*bytesPerPixel;
    let value;
    if(bitpix===8)value=view.getUint8(offset);
    else if(bitpix===16)value=view.getInt16(offset,false);
    else if(bitpix===32)value=view.getInt32(offset,false);
    else if(bitpix===-32)value=view.getFloat32(offset,false);
    else value=view.getFloat64(offset,false);
    pixels[i]=value*scale+zero;
  }
  return {width,height,pixels,cards,headerBytes,bitpix};
}

function median(values) {
  if(!values.length)return 0;
  values.sort((a,b)=>a-b);
  const middle=Math.floor(values.length/2);
  return values.length%2?values[middle]:(values[middle-1]+values[middle])/2;
}

export function extractCentroids(image, options = {}) {
  const {width,height,pixels}=image;
  const sample=[];
  const stride=Math.max(1,Math.floor(Math.sqrt(width*height/20000)));
  for(let y=0;y<height;y+=stride)for(let x=0;x<width;x+=stride){
    const v=pixels[y*width+x];if(Number.isFinite(v))sample.push(v);
  }
  const background=median(sample);
  const sigma=1.4826*median(sample.map(v=>Math.abs(v-background)));
  const threshold=background+Math.max(Number(options.minimumSignal||0),5*sigma);
  const maxSources=Math.min(500,options.maxSources||250);
  const sources=[];
  const edge=4;
  for(let y=edge;y<height-edge;y+=1){
    for(let x=edge;x<width-edge;x+=1){
      const peak=pixels[y*width+x];
      if(!Number.isFinite(peak)||peak<=threshold)continue;
      let isMaximum=true;
      for(let dy=-1;dy<=1&&isMaximum;dy++)for(let dx=-1;dx<=1;dx++){
        if(!dx&&!dy)continue;
        if(pixels[(y+dy)*width+x+dx]>peak){isMaximum=false;break;}
      }
      if(!isMaximum)continue;
      let flux=0,wx=0,wy=0,mxx=0,myy=0;
      for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){
        const signal=Math.max(0,pixels[(y+dy)*width+x+dx]-background);
        flux+=signal;wx+=(x+dx)*signal;wy+=(y+dy)*signal;
      }
      if(flux<=0)continue;
      const cx=wx/flux,cy=wy/flux;
      for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){
        const signal=Math.max(0,pixels[(y+dy)*width+x+dx]-background);
        mxx+=(x+dx-cx)**2*signal;myy+=(y+dy-cy)**2*signal;
      }
      const sigmaX=Math.sqrt(mxx/flux),sigmaY=Math.sqrt(myy/flux);
      const fwhm=2.35482*Math.sqrt((sigmaX*sigmaX+sigmaY*sigmaY)/2);
      const snr=flux/Math.sqrt(Math.max(flux,1)+49*sigma*sigma);
      const centroidSigmaPx=Math.max(0.03,fwhm/(2.35482*Math.max(snr,1)));
      if(sources.some(s=>Math.hypot(s.x-cx,s.y-cy)<7))continue;
      sources.push({x:cx,y:cy,peak,flux,snr,fwhmPx:fwhm,centroidSigmaPx});
      if(sources.length>=maxSources)break;
    }
    if(sources.length>=maxSources)break;
  }
  sources.sort((a,b)=>b.snr-a.snr);
  return {sources,background,sigma,threshold,method:"FITS primary-image local-maximum and flux-weighted centroid screen",
    caveat:"Centroid uncertainty is an approximate signal-to-noise estimate, not a validated end-to-end astrometric error budget. Saturated, blended, cosmic-ray and non-stellar sources require review."};
}
