function median(values) {
  const sorted = values.sort((a,b)=>a-b);
  const middle = Math.floor(sorted.length/2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle-1]+sorted[middle])/2;
}
function luminance(data,index) {
  return 0.2126*data[index] + 0.7152*data[index+1] + 0.0722*data[index+2];
}
function findBrightSources(frame, maxSources=500) {
  const {data,width,height}=frame;
  const samples=[];
  const stride=Math.max(4,Math.floor(Math.sqrt(width*height/12000)));
  for(let y=2;y<height-2;y+=stride) for(let x=2;x<width-2;x+=stride) samples.push(luminance(data,(y*width+x)*4));
  const background=median(samples);
  const deviations=samples.map(v=>Math.abs(v-background));
  const sigma=1.4826*median(deviations);
  const threshold=background+Math.max(8,5*sigma);
  const sources=[];
  for(let y=3;y<height-3;y+=1) {
    for(let x=3;x<width-3;x+=1) {
      const index=(y*width+x)*4, peak=luminance(data,index);
      if(peak<threshold) continue;
      let maximum=true;
      for(let dy=-1;dy<=1&&maximum;dy++) for(let dx=-1;dx<=1;dx++) {
        if(dx===0&&dy===0) continue;
        if(luminance(data,((y+dy)*width+x+dx)*4)>peak) {maximum=false;break;}
      }
      if(!maximum) continue;
      let weightedX=0,weightedY=0,total=0;
      for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++) {
        const flux=Math.max(0,luminance(data,((y+dy)*width+x+dx)*4)-background);
        weightedX+=(x+dx)*flux;weightedY+=(y+dy)*flux;total+=flux;
      }
      if(total<=0) continue;
      sources.push({x:weightedX/total,y:weightedY/total,peak,flux:total});
    }
  }
  sources.sort((a,b)=>b.peak-a.peak);
  const unique=[];
  for(const source of sources) {
    if(unique.every(other=>Math.hypot(source.x-other.x,source.y-other.y)>5)) unique.push(source);
    if(unique.length>=maxSources) break;
  }
  return {sources:unique,background,sigma,threshold};
}

export function detectMovingSources(frames, options={}) {
  if(!Array.isArray(frames)||frames.length!==3) throw new Error("Exactly three registered frames are required.");
  const {width,height}=frames[0];
  if(!width||!height||width>2048||height>2048||width*height>4194304) throw new Error("Frame dimensions must be no larger than 2048 × 2048 and 4 megapixels after browser-side downsampling.");
  if(frames.some(f=>f.width!==width||f.height!==height||!f.data||f.data.length!==width*height*4)) throw new Error("All three frames must have identical dimensions and valid RGBA pixel data.");
  const times=frames.map(f=>new Date(f.observedAt).getTime());
  if(times.some(t=>!Number.isFinite(t))||!(times[0]<times[1]&&times[1]<times[2])) throw new Error("Enter three valid observation times in strictly increasing order.");
  const detected=frames.map(f=>findBrightSources(f));
  const maxShift=options.maxShiftPixels??40;
  const minShift=options.minShiftPixels??1.2;
  const candidates=[];
  for(const a of detected[0].sources) {
    const b=detected[1].sources.map(p=>({...p,d:Math.hypot(p.x-a.x,p.y-a.y)})).filter(p=>p.d>=minShift&&p.d<=maxShift).sort((p,q)=>p.d-q.d)[0];
    if(!b) continue;
    const c=detected[2].sources.map(p=>({...p,d:Math.hypot(p.x-b.x,p.y-b.y)})).filter(p=>p.d>=minShift&&p.d<=maxShift).sort((p,q)=>p.d-q.d)[0];
    if(!c) continue;
    const v1={x:b.x-a.x,y:b.y-a.y},v2={x:c.x-b.x,y:c.y-b.y};
    const speed1=Math.hypot(v1.x,v1.y),speed2=Math.hypot(v2.x,v2.y);
    const linearResidual=Math.hypot(v2.x-v1.x,v2.y-v1.y);
    if(speed2/speed1<0.5||speed2/speed1>2||linearResidual>(options.linearityTolerance??2.5)) continue;
    if(candidates.some(existing=>Math.hypot(existing.frame1.x-a.x,existing.frame1.y-a.y)<6)) continue;
    const seconds=(times[2]-times[0])/1000;
    candidates.push({
      frame1:{x:Number(a.x.toFixed(2)),y:Number(a.y.toFixed(2))},
      frame2:{x:Number(b.x.toFixed(2)),y:Number(b.y.toFixed(2))},
      frame3:{x:Number(c.x.toFixed(2)),y:Number(c.y.toFixed(2))},
      displacementPixels:Number(Math.hypot(c.x-a.x,c.y-a.y).toFixed(2)),
      averageMotionPixelsPerSecond:Number((Math.hypot(c.x-a.x,c.y-a.y)/seconds).toFixed(4)),
      linearResidualPixels:Number(linearResidual.toFixed(2)),
      peakLevels:[a.peak,b.peak,c.peak]
    });
  }
  return {width,height,sourceCounts:detected.map(x=>x.sources.length),backgroundLevels:detected.map(x=>Number(x.background.toFixed(2))),candidates:candidates.slice(0,100),method:"three-frame registered raster centroid track",scientificLimitations:["This is a screening heuristic, not validated astrometry.","Pixel coordinates refer to the browser-resampled image grid, not the original sensor grid.","Frames must be calibrated and accurately registered to the same pixel grid.","Cosmic rays, hot pixels, satellites, aircraft and image artefacts can create false candidates.","No RA/Dec or orbit is calculated without a plate solution and time-aware WCS."]};
}
