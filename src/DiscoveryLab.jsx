import React, { useEffect, useMemo, useState } from "react";
import "./discovery-lab.css";
import { detectMovingSources } from "./discovery-science.js";
import { decodeFitsImage, extractCentroids, pixelToSky } from "../lib/discovery-astrometry.js";
import { buildAdesReviewPsv } from "./discovery-ades.js";
import { angularTrackMetrics, fitLinearApparentMotion } from "./discovery-track.js";

const localInputNow = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0,16); };
const blankCandidate = { candidateType: "asteroid", provisionalName: "", source: "manual", firstDetectedAt: "", notes: "" };
const blankSession = { sessionName: "", siteName: "", latitude: "", longitude: "", elevationM: "", instrument: "", camera: "", startedAt: localInputNow() };
const blankObservation = { sessionId: "", observedAt: localInputNow(), raDeg: "", decDeg: "", uncertaintyArcsec: "", magnitude: "", band: "", coordinateFrame: "unspecified", equinox: "", method: "manual", sourceReference: "", notes: "" };
const fmt = (value) => value ? new Date(value).toLocaleString() : "Not recorded";
async function request(url, options = {}) {
  const response = await fetch(url, { headers: { "Content-Type": "application/json" }, ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Discovery Lab request failed");
  return data;
}
export default function DiscoveryLab() {
  const [data,setData] = useState({ candidates: [], sessions: [], observations: [], images: [] });
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [candidate,setCandidate] = useState(blankCandidate);
  const [observation,setObservation] = useState(blankObservation);
  const [session,setSession] = useState(blankSession);
  const [reviewStatus,setReviewStatus] = useState("needs_more_data");
  const [selected,setSelected] = useState("");
  const [filter,setFilter] = useState("all");
  const [busy,setBusy] = useState(false);
  const [evidenceFile,setEvidenceFile] = useState(null);
  const [evidenceCandidate,setEvidenceCandidate] = useState("");
  const [evidenceCapturedAt,setEvidenceCapturedAt] = useState("");
  const [uploading,setUploading] = useState(false);
  const [frameFiles,setFrameFiles] = useState([]);
  const [frameTimes,setFrameTimes] = useState(["","",""]);
  const [framesRegistered,setFramesRegistered] = useState(false);
  const [motionBusy,setMotionBusy] = useState(false);
  const [motionResult,setMotionResult] = useState(null);
  const [motionCandidateType,setMotionCandidateType] = useState("asteroid");
  const [evidenceInputKey,setEvidenceInputKey] = useState(0);
  const [crossmatchSite,setCrossmatchSite] = useState({latitude:"",longitude:"",altitudeM:"0",magnitudeLimit:"22"});
  const [crossmatchBusy,setCrossmatchBusy] = useState("");
  const [crossmatchResults,setCrossmatchResults] = useState({});
  const [astrometryBusy,setAstrometryBusy] = useState("");
  const [astrometryResults,setAstrometryResults] = useState({});
  const [astrometrySessions,setAstrometrySessions] = useState({});
  const [targetCrossmatchBusy,setTargetCrossmatchBusy] = useState("");
  const [adesStationCode,setAdesStationCode] = useState("");
  const [adesCatalogue,setAdesCatalogue] = useState("");

  async function refresh() {
    setLoading(true); setError("");
    try { const result = await request("/api/discovery"); setData(result); }
    catch(e) { setError(e.message); }
    finally { setLoading(false); }
  }
  useEffect(()=>{ refresh(); },[]);
  const visible = useMemo(()=>data.candidates.filter(c=>filter==="all"||c.candidate_type===filter),[data.candidates,filter]);
  const activeCandidate = data.candidates.find(c=>c.id===selected) || visible[0] || null;
  async function uploadEvidence(e) {
    e.preventDefault();
    if(!evidenceFile) return;
    setUploading(true); setError(""); setNotice("");
    try {
      const extension=evidenceFile.name.toLowerCase();
      const isFits=/\.(fits|fit|fts|fits\.fz)$/.test(extension);
      const mediaType=evidenceFile.type || (isFits?"application/fits":"application/octet-stream");
      const digest=await crypto.subtle.digest("SHA-256",await evidenceFile.arrayBuffer());
      const sha256=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join("");
      const prepared=await request("/api/discovery",{method:"POST",body:JSON.stringify({
        action:"prepare-image-upload",fileName:evidenceFile.name,mediaType,byteSize:evidenceFile.size,sha256,
        candidateId:evidenceCandidate||null,capturedAt:evidenceCapturedAt?new Date(evidenceCapturedAt).toISOString():null
      })});
      const uploadForm=new FormData();
      Object.entries(prepared.upload.fields||{}).forEach(([key,value])=>uploadForm.append(key,value));
      uploadForm.append("file",evidenceFile);
      const transfer=await fetch(prepared.upload.url,{method:prepared.upload.method,body:uploadForm});
      if(!transfer.ok) throw new Error("Private object-storage upload failed ("+transfer.status+"). Retry the upload.");
      const confirmed=await request("/api/discovery",{method:"POST",body:JSON.stringify({action:"confirm-image-upload",imageId:prepared.image.id})});
      setNotice("Evidence uploaded and validated privately: "+confirmed.image.file_name);
      setEvidenceFile(null);setEvidenceCapturedAt("");setEvidenceInputKey(v=>v+1);
      await refresh();
    } catch(err) { setError(err.message); }
    finally { setUploading(false); }
  }
  async function downloadEvidence(image) {
    setBusy(true);setError("");
    try {
      const result=await request("/api/discovery",{method:"POST",body:JSON.stringify({action:"download-image",imageId:image.id})});
      window.location.assign(result.url);
    } catch(err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function solveImage(image) {
    setBusy(true);setError("");setNotice("");
    try {
      const result=await request("/api/discovery",{method:"POST",body:JSON.stringify({action:"plate-solve",imageId:image.id})});
      setNotice(result.message||"Plate-solving job submitted.");await refresh();
    } catch(err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function refreshPlateSolve(image) {
    setBusy(true);setError("");setNotice("");
    try {
      const result=await request("/api/discovery",{method:"POST",body:JSON.stringify({action:"plate-solve-status",imageId:image.id})});
      setNotice("Plate-solving status: "+result.status+(result.result?.centerRaDeg!=null?" · field centre RA "+Number(result.result.centerRaDeg).toFixed(5)+"°, Dec "+Number(result.result.centerDecDeg).toFixed(5)+"°":""));
      await refresh();
    } catch(err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function runMotionScreen() {
    setMotionBusy(true);setError("");setNotice("");setMotionResult(null);
    try {
      if(frameFiles.length!==3) throw new Error("Select exactly three PNG, JPEG or WebP frames.");
      if(!framesRegistered) throw new Error("Confirm that all three frames are calibrated and registered to the same pixel grid.");
      if(frameTimes.some(v=>!v)) throw new Error("Enter the observation time for all three frames.");
      const frames=[];
      for(let i=0;i<3;i++) {
        const bitmap=await createImageBitmap(frameFiles[i]);
        const canvas=document.createElement("canvas");const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
        const context=canvas.getContext("2d",{willReadFrequently:true});
        context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
        frames.push({width:canvas.width,height:canvas.height,data:context.getImageData(0,0,canvas.width,canvas.height).data,observedAt:new Date(frameTimes[i]).toISOString()});
      }
      const result=detectMovingSources(frames);
      setMotionResult(result);
      setNotice("Screening complete. "+result.candidates.length+" possible moving-source track(s) found. These are unverified pixel-space candidates.");
    } catch(err) { setError(err.message); }
    finally { setMotionBusy(false); }
  }
  async function saveMotionCandidate(track,index) {
    setBusy(true);setError("");
    try {
      await request("/api/discovery",{method:"POST",body:JSON.stringify({
        action:"candidate",candidateType:motionCandidateType,provisionalName:"Raster-track-"+new Date().toISOString().replace(/[-:.TZ]/g,"").slice(0,14)+"-"+(index+1),
        source:"automated-raster-screen",firstDetectedAt:new Date(frameTimes[0]).toISOString(),
        notes:"Preliminary three-frame registered raster screen. Pixel centroids: "+JSON.stringify(track)+". Not a confirmed object; plate-solve, astrometry, catalogue cross-match and independent follow-up are still required."
      })});
      setNotice("Provisional moving-source candidate saved to your private register.");await refresh();
    } catch(err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function measureFitsSources(image) {
    setAstrometryBusy(image.id);setError("");setNotice("");
    try {
      if(image.image_format!=="fits"||!image.candidate_id||!image.captured_at)throw new Error("A linked candidate, uncompressed FITS image and capture timestamp are required.");
      let wcs=image.wcs_header;
      if(!wcs||!Object.keys(wcs).length){const fetched=await request("/api/discovery",{method:"POST",body:JSON.stringify({action:"fetch-wcs",imageId:image.id})});wcs=fetched.header;await refresh();}
      const signed=await request("/api/discovery",{method:"POST",body:JSON.stringify({action:"download-image",imageId:image.id})});
      const response=await fetch(signed.url);if(!response.ok)throw new Error("Private FITS download failed ("+response.status+").");
      const buffer=await response.arrayBuffer();if(buffer.byteLength>50*1024*1024)throw new Error("Browser astrometry is limited to 50 MB per FITS image on this mobile workflow.");
      const imageData=decodeFitsImage(buffer);
      const extracted=extractCentroids(imageData,{maxSources:250});
      const sources=extracted.sources.map((source,index)=>{const sky=pixelToSky(wcs,source.x,source.y);return {...source,...sky,index:index+1,uncertaintyArcsec:source.centroidSigmaPx*sky.pixelScaleArcsec};});
      const previewScale=Math.min(1,1200/Math.max(imageData.width,imageData.height));
      const previewWidth=Math.max(1,Math.round(imageData.width*previewScale)),previewHeight=Math.max(1,Math.round(imageData.height*previewScale));
      const sample=[];const sampleStride=Math.max(1,Math.floor(imageData.pixels.length/50000));
      for(let i=0;i<imageData.pixels.length;i+=sampleStride)if(Number.isFinite(imageData.pixels[i]))sample.push(imageData.pixels[i]);
      sample.sort((a,b)=>a-b);
      const low=sample[Math.floor(sample.length*0.01)]??0,high=sample[Math.floor(sample.length*0.99)]??1;
      const canvas=document.createElement("canvas");canvas.width=previewWidth;canvas.height=previewHeight;
      const ctx=canvas.getContext("2d");const pixels=ctx.createImageData(previewWidth,previewHeight);
      for(let y=0;y<previewHeight;y++)for(let x=0;x<previewWidth;x++){
        const originalX=Math.min(imageData.width-1,Math.floor(x/previewScale)),originalY=Math.min(imageData.height-1,Math.floor(y/previewScale));
        const value=imageData.pixels[originalY*imageData.width+originalX];
        const gray=Math.max(0,Math.min(255,Math.round((value-low)/Math.max(high-low,1e-12)*255)));
        const p=(y*previewWidth+x)*4;pixels.data[p]=gray;pixels.data[p+1]=gray;pixels.data[p+2]=gray;pixels.data[p+3]=255;
      }
      ctx.putImageData(pixels,0,0);
      sources.slice(0,80).forEach(source=>{
        const x=source.x*previewScale,y=source.y*previewScale;
        ctx.beginPath();ctx.arc(x,y,Math.max(5,7*previewScale),0,Math.PI*2);ctx.strokeStyle="#ff6b6b";ctx.lineWidth=1.5;ctx.stroke();
        ctx.fillStyle="#ff6b6b";ctx.font="11px sans-serif";ctx.fillText(String(source.index),x+7,y-7);
      });
      const previewUrl=canvas.toDataURL("image/png");
      setAstrometryResults(old=>({...old,[image.id]:{sources,previewUrl,width:imageData.width,height:imageData.height,bitpix:imageData.bitpix,background:extracted.background,noiseSigma:extracted.sigma,threshold:extracted.threshold,method:extracted.method,caveat:extracted.caveat,header:wcs}}));
      setNotice("FITS source extraction complete. Select the suspected moving object only after visually checking its location against the original image.");
    } catch(err) {setError(err.message);}
    finally {setAstrometryBusy("");}
  }
  async function saveAstrometricSource(image,source,sessionId) {
    setBusy(true);setError("");
    try {
      await request("/api/discovery",{method:"POST",body:JSON.stringify({action:"observation",candidateId:image.candidate_id,sessionId,imageId:image.id,observedAt:image.captured_at,raDeg:source.raDeg,decDeg:source.decDeg,uncertaintyArcsec:source.uncertaintyArcsec,coordinateFrame:source.coordinateFrame,equinox:source.equinox,method:"fits-centroid-wcs",sourceReference:"Astrometry.net WCS FITS job "+image.plate_solve_job_id+"; evidence image "+image.id,notes:"Pixel centroid x="+source.x.toFixed(3)+", y="+source.y.toFixed(3)+"; SNR≈"+source.snr.toFixed(1)+"; FWHM≈"+source.fwhmPx.toFixed(2)+" px. Positional uncertainty is an approximate centroid-only estimate; not a complete astrometric error budget."})});
      setNotice("Measured RA/Dec saved as a provisional observation. Review image quality and uncertainty before any external submission.");await refresh();
    } catch(err) {setError(err.message);}
    finally {setBusy(false);}
  }

  function exportAdesDraft() {
    try {
      const content=buildAdesReviewPsv(data.observations,data.candidates,adesStationCode,adesCatalogue);
      const url=URL.createObjectURL(new Blob([content],{type:"text/plain;charset=utf-8"}));
      const a=document.createElement("a");a.href=url;a.download="orbitscope-ades-review-draft.psv";a.click();URL.revokeObjectURL(url);
      setNotice("ADES PSV review draft generated. It has not been validated or submitted to the MPC.");
    } catch(err) {setError(err.message);}
  }
  async function crossmatchImage(image) {
    setCrossmatchBusy(image.id);setError("");setNotice("");
    try {
      const result=await request("/api/discovery",{method:"POST",body:JSON.stringify({
        action:"catalogue-crossmatch",imageId:image.id,latitude:crossmatchSite.latitude,
        longitude:crossmatchSite.longitude,altitudeM:crossmatchSite.altitudeM,magnitudeLimit:crossmatchSite.magnitudeLimit
      })});
      setCrossmatchResults(old=>({...old,[image.id]:result}));
      setNotice("NASA/JPL field-of-view catalogue comparison completed. Review each possible match against the measured track.");
      await refresh();
    } catch(err) { setError(err.message); }
    finally { setCrossmatchBusy(""); }
  }
  async function crossmatchObservation(observation) {
    setTargetCrossmatchBusy(observation.id);setError("");setNotice("");
    try {
      await request("/api/discovery",{method:"POST",body:JSON.stringify({action:"target-crossmatch",observationId:observation.id,magnitudeLimit:crossmatchSite.magnitudeLimit})});
      setNotice("Per-target JPL comparison completed. Review the predicted coordinates and uncertainty caveat; no identity is automatically confirmed.");
      await refresh();
    } catch(err) {setError(err.message);}
    finally {setTargetCrossmatchBusy("");}
  }
  async function createCandidate(e) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      await request("/api/discovery",{method:"POST",body:JSON.stringify({action:"candidate",...candidate})});
      setCandidate(blankCandidate); setNotice("Candidate saved privately. This is a research record, not a confirmed discovery."); await refresh();
    } catch(err) { setError(err.message); } finally { setBusy(false); }
  }
  async function createSession(e) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      await request("/api/discovery",{method:"POST",body:JSON.stringify({action:"session",...session,startedAt:new Date(session.startedAt).toISOString()})});
      setSession(blankSession); setNotice("Observing session saved to your private research workspace."); await refresh();
    } catch(err) { setError(err.message); } finally { setBusy(false); }
  }
  async function submitReview() {
    if(!activeCandidate) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await request("/api/discovery",{method:"POST",body:JSON.stringify({action:"review",candidateId:activeCandidate.id,reviewStatus,reviewNotes:"Owner review recorded in Discovery Lab."})});
      setNotice("Candidate review recorded. This does not confer an official discovery designation."); await refresh();
    } catch(err) { setError(err.message); } finally { setBusy(false); }
  }
  async function createObservation(e) {
    e.preventDefault(); if(!activeCandidate) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await request("/api/discovery",{method:"POST",body:JSON.stringify({action:"observation",candidateId:activeCandidate.id,...observation,observedAt:new Date(observation.observedAt).toISOString()})});
      setObservation(blankObservation); setNotice("Observation recorded. Measurement quality and catalogue matching still require review."); await refresh();
    } catch(err) { setError(err.message); } finally { setBusy(false); }
  }
  return <main className="discovery-lab">
    <header className="discovery-hero">
      <div><small>ORBIT SCOPE · SCIENTIFIC WORKSPACE</small><h2>Discovery Lab</h2><p>Record observations, organise candidates and build an auditable research history for asteroids, comets and meteor events.</p></div>
      <div className="discovery-mode"><b>PRIVATE RESEARCH</b><span>Image intake · FITS validation · Preliminary screening</span></div>
    </header>
    <div className="discovery-notice"><b>Scientific status:</b> Private image intake, FITS header validation and three-frame raster screening are available in this Preview build. Plate solving requires an Astrometry.net API key. Raster tracks are provisional pixel-space detections, not validated astrometry or official discoveries.</div>
    {error&&<p className="discovery-error" role="alert">{error}</p>}
    {notice&&<p className="discovery-success" role="status">{notice}</p>}
    <section className="discovery-stats">
      <article><span>Research candidates</span><strong>{data.candidates.length}</strong></article>
      <article><span>Recorded observations</span><strong>{data.observations.length}</strong></article>
      <article><span>Observing sessions</span><strong>{data.sessions.length}</strong></article>
      <article><span>Unmatched candidates</span><strong>{data.candidates.filter(c=>["unmatched_candidate","follow_up_required"].includes(c.status)).length}</strong></article>
    </section>
    <section className="discovery-grid">
      <form className="discovery-card" onSubmit={createCandidate}>
        <div className="discovery-card-head"><div><small>STEP 01</small><h3>Register a candidate</h3></div><span>Private</span></div>
        <label>Object category<select value={candidate.candidateType} onChange={e=>setCandidate({...candidate,candidateType:e.target.value})}><option value="asteroid">Asteroid candidate</option><option value="comet">Comet candidate</option><option value="meteor_event">Meteor event</option></select></label>
        <label>Temporary research name<input required maxLength="120" value={candidate.provisionalName} onChange={e=>setCandidate({...candidate,provisionalName:e.target.value})} placeholder="e.g. Candidate 2026-OBS-001"/></label>
        <label>How was it identified?<select value={candidate.source} onChange={e=>setCandidate({...candidate,source:e.target.value})}><option value="manual">Manual observation</option><option value="citizen-science">Citizen-science project</option><option value="public-survey">Public survey data</option><option value="collaborator">Observatory collaborator</option></select></label>
        <label>First detection time (optional)<input type="datetime-local" value={candidate.firstDetectedAt} onChange={e=>setCandidate({...candidate,firstDetectedAt:e.target.value})}/></label>
        <label>Research notes<textarea rows="3" maxLength="3000" value={candidate.notes} onChange={e=>setCandidate({...candidate,notes:e.target.value})} placeholder="Describe the source image, suspected motion or reason for review."/></label>
        <button disabled={busy}>{busy?"Saving…":"Save private candidate"}</button>
      </form>
      <form className="discovery-card" onSubmit={createObservation}>
        <div className="discovery-card-head"><div><small>STEP 02</small><h3>Record an observation</h3></div><span>UTC required</span></div>
        <label>Candidate<select required value={activeCandidate?.id||""} onChange={e=>setSelected(e.target.value)}>{visible.map(c=><option key={c.id} value={c.id}>{c.provisional_name} · {c.candidate_type}</option>)}</select></label>
        {!activeCandidate&&<p className="discovery-muted">Create a candidate first to record an observation.</p>}
        <label>Observation time<input required type="datetime-local" value={observation.observedAt} onChange={e=>setObservation({...observation,observedAt:e.target.value})}/><small>Enter the observing time in your local device time; the API stores it as UTC.</small></label>
        <label>Observing session (optional)<select value={observation.sessionId} onChange={e=>setObservation({...observation,sessionId:e.target.value})}><option value="">Not linked to a session</option>{data.sessions.map(x=><option key={x.id} value={x.id}>{x.session_name} · {fmt(x.started_at)}</option>)}</select></label>
        <div className="discovery-two"><label>RA (degrees)<input type="number" min="0" max="359.999999" step="any" value={observation.raDeg} onChange={e=>setObservation({...observation,raDeg:e.target.value})} placeholder="0–360"/></label><label>Dec (degrees)<input type="number" min="-90" max="90" step="any" value={observation.decDeg} onChange={e=>setObservation({...observation,decDeg:e.target.value})} placeholder="−90–90"/></label></div>
        <div className="discovery-two"><label>Position uncertainty (arcsec)<input type="number" min="0" step="any" value={observation.uncertaintyArcsec} onChange={e=>setObservation({...observation,uncertaintyArcsec:e.target.value})} placeholder="e.g. 0.8"/></label><label>Magnitude<input type="number" step="any" value={observation.magnitude} onChange={e=>setObservation({...observation,magnitude:e.target.value})} placeholder="Apparent magnitude"/></label></div>
        <label>Photometric band<input value={observation.band} onChange={e=>setObservation({...observation,band:e.target.value})} placeholder="e.g. V, R, clear"/></label>
        <div className="discovery-two"><label>Celestial reference frame<select value={observation.coordinateFrame} onChange={e=>setObservation({...observation,coordinateFrame:e.target.value})}><option value="unspecified">Unspecified — verify source</option><option value="ICRS">ICRS</option><option value="FK5">FK5</option><option value="apparent">Apparent / topocentric</option></select></label><label>Equinox / epoch<input value={observation.equinox} onChange={e=>setObservation({...observation,equinox:e.target.value})} placeholder="e.g. J2000.0"/></label></div>
        <label>Measurement method<select value={observation.method} onChange={e=>setObservation({...observation,method:e.target.value})}><option value="manual">Manual measurement</option><option value="plate-solved">Plate-solved image</option><option value="survey-catalogue">Survey catalogue</option><option value="collaborator">Collaborator measurement</option></select></label>
        <label>Source reference<input value={observation.sourceReference} onChange={e=>setObservation({...observation,sourceReference:e.target.value})} placeholder="Dataset, image ID or source URL"/></label>
        <label>Measurement notes<textarea rows="2" value={observation.notes} onChange={e=>setObservation({...observation,notes:e.target.value})}/></label>
        <button disabled={busy||!activeCandidate}>{busy?"Saving…":"Save observation"}</button>
      </form>
    </section>
    <form className="discovery-card discovery-session-form" onSubmit={createSession}>
      <div className="discovery-card-head"><div><small>OBSERVING LOG</small><h3>Create an observing session</h3></div><span>Private</span></div>
      <div className="discovery-two"><label>Session name<input required maxLength="120" value={session.sessionName} onChange={e=>setSession({...session,sessionName:e.target.value})} placeholder="e.g. Asteroid field observation"/></label><label>Start time<input required type="datetime-local" value={session.startedAt} onChange={e=>setSession({...session,startedAt:e.target.value})}/></label></div>
      <div className="discovery-two"><label>Site name<input value={session.siteName} onChange={e=>setSession({...session,siteName:e.target.value})} placeholder="Observing site or observatory"/></label><label>Instrument<input value={session.instrument} onChange={e=>setSession({...session,instrument:e.target.value})} placeholder="Telescope / lens"/></label></div>
      <div className="discovery-two"><label>Latitude<input type="number" min="-90" max="90" step="any" value={session.latitude} onChange={e=>setSession({...session,latitude:e.target.value})}/></label><label>Longitude<input type="number" min="-180" max="180" step="any" value={session.longitude} onChange={e=>setSession({...session,longitude:e.target.value})}/></label></div>
      <div className="discovery-two"><label>Elevation (metres)<input type="number" step="any" value={session.elevationM} onChange={e=>setSession({...session,elevationM:e.target.value})}/></label><label>Camera<input value={session.camera} onChange={e=>setSession({...session,camera:e.target.value})} placeholder="Camera model / sensor"/></label></div>
      <button disabled={busy}>{busy?"Saving…":"Save observing session"}</button>
    </form>
    <form className="discovery-card discovery-evidence" onSubmit={uploadEvidence}>
      <div className="discovery-card-head"><div><small>STEP 04 · EVIDENCE INTAKE</small><h3>Upload observation image</h3></div><span>Private storage</span></div>
      <p className="discovery-muted">Accepted: FITS / FIT / FTS, PNG, JPEG and WebP. Maximum 100 MB per image. FITS headers are checked server-side before the image is marked validated.</p>
      <label>Evidence file<input key={evidenceInputKey} required type="file" accept=".fits,.fits.fz,.fit,.fts,.fz,.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp,application/fits" onChange={e=>setEvidenceFile(e.target.files?.[0]||null)}/></label>
      <div className="discovery-two"><label>Link to candidate (optional)<select value={evidenceCandidate} onChange={e=>setEvidenceCandidate(e.target.value)}><option value="">No candidate association</option>{data.candidates.map(c=><option key={c.id} value={c.id}>{c.provisional_name}</option>)}</select></label><label>Capture time (optional)<input type="datetime-local" value={evidenceCapturedAt} onChange={e=>setEvidenceCapturedAt(e.target.value)}/></label></div>
      <button disabled={uploading||!evidenceFile}>{uploading?"Uploading and validating…":"Upload private evidence"}</button>
      <small className="discovery-muted">A SHA-256 checksum is calculated in your browser and stored with the evidence metadata. Upload bytes go directly to the private Neon Preview bucket.</small>
    </form>
    <section className="discovery-card discovery-register">
      <div className="discovery-card-head"><div><small>STEP 05 · ASTROMETRY</small><h3>Plate-solving & image evidence</h3></div><span>{data.plateSolveConfigured?"Astrometry.net configured":"API key required"}</span></div>
      <p className="discovery-muted">Plate solving maps image pixels to celestial coordinates. The service receives the selected image; requests are marked non-public in the Astrometry.net submission settings. Its calibration centre is not automatically treated as the moving object's position.</p>
      {!data.plateSolveConfigured&&<p className="discovery-muted">To enable this integration, add ASTROMETRY_NET_API_KEY as an encrypted Preview-only Vercel environment variable for feature/auth-foundation.</p>}
      <div className="discovery-two">
        <label>Observing latitude (° north +)<input type="number" min="-90" max="90" step="any" value={crossmatchSite.latitude} onChange={e=>setCrossmatchSite(v=>({...v,latitude:e.target.value}))} placeholder="Required"/></label>
        <label>Observing longitude (° east +)<input type="number" min="-180" max="180" step="any" value={crossmatchSite.longitude} onChange={e=>setCrossmatchSite(v=>({...v,longitude:e.target.value}))} placeholder="Required"/></label>
      </div>
      <div className="discovery-two">
        <label>Site elevation (metres)<input type="number" min="-500" max="10000" step="any" value={crossmatchSite.altitudeM} onChange={e=>setCrossmatchSite(v=>({...v,altitudeM:e.target.value}))}/></label>
        <label>Visual magnitude limit<input type="number" min="5" max="30" step="0.5" value={crossmatchSite.magnitudeLimit} onChange={e=>setCrossmatchSite(v=>({...v,magnitudeLimit:e.target.value}))}/></label>
      </div>
      <small className="discovery-muted">Enter the actual observing site used for this exposure, not your current phone location unless they are the same. JPL uses the site, UTC exposure time and plate-solved field geometry to predict known objects in the field.</small>
      {data.images.length===0&&<p className="discovery-muted">No evidence images uploaded yet.</p>}
      {data.images.map(image=><article className="discovery-image-row" key={image.id}>
        <div className="discovery-image-info"><b>{image.file_name}</b><small>{image.image_format?.toUpperCase()} · {(Number(image.byte_size)/1048576).toFixed(2)} MB · {image.upload_status}</small>
          {image.image_format==="fits"&&image.fits_valid&&<small>FITS {image.fits_header?.width} × {image.fits_header?.height} · BITPIX {image.fits_header?.bitpix}</small>}
          {image.plate_solve_result?.centerRaDeg!=null&&<small>Field centre: RA {Number(image.plate_solve_result.centerRaDeg).toFixed(5)}° · Dec {Number(image.plate_solve_result.centerDecDeg).toFixed(5)}°</small>}
        </div>
        <div className="discovery-image-actions">
          {image.upload_status==="validated"&&<button type="button" disabled={busy} onClick={()=>downloadEvidence(image)}>Download</button>}
          {image.upload_status==="validated"&&<button type="button" disabled={busy||!data.plateSolveConfigured||image.plate_solve_status!=="not_requested"} onClick={()=>solveImage(image)}>Plate solve</button>}
          {["queued","solving"].includes(image.plate_solve_status)&&<button type="button" disabled={busy} onClick={()=>refreshPlateSolve(image)}>Check solve</button>}
          {image.upload_status==="validated"&&image.plate_solve_status==="solved"&&<button type="button" disabled={crossmatchBusy===image.id||!image.candidate_id||!crossmatchSite.latitude||!crossmatchSite.longitude} onClick={()=>crossmatchImage(image)}>{crossmatchBusy===image.id?"Checking JPL…":"Check known asteroids / comets"}</button>}
          {image.upload_status==="validated"&&image.plate_solve_status==="solved"&&<button type="button" disabled={astrometryBusy===image.id||!image.candidate_id||image.image_format!=="fits"||!image.captured_at} onClick={()=>measureFitsSources(image)}>{astrometryBusy===image.id?"Extracting sources…":"Measure FITS sources → RA/Dec"}</button>}
          <span>{image.plate_solve_status?.replaceAll("_"," ")}</span>
        </div>
        {data.matches.filter(match=>match.candidate_id===image.candidate_id&&match.catalogue==="NASA/JPL SB Ident").length>0&&<div className="discovery-motion-results">
          <b>Saved JPL catalogue comparison</b>
          {data.matches.filter(match=>match.candidate_id===image.candidate_id&&match.catalogue==="NASA/JPL SB Ident").map(match=><small key={match.id}>{match.matched_designation||"No known object returned"} · {match.match_status.replaceAll("_"," ")}{match.angular_separation_arcsec!=null?" · "+Number(match.angular_separation_arcsec).toFixed(1)+"″ from field centre":""} · queried {fmt(match.queried_at)}</small>)}
        </div>}
        {astrometryResults[image.id]&&<div className="discovery-motion-results">
          <label>Observing session for this exposure
            <select value={astrometrySessions[image.id]||""} onChange={e=>setAstrometrySessions(old=>({...old,[image.id]:e.target.value}))}>
              <option value="">Select the actual observing session</option>
              {data.sessions.filter(session=>new Date(session.started_at)<=new Date(image.captured_at)&&(!session.ended_at||new Date(session.ended_at)>=new Date(image.captured_at))).map(session=><option key={session.id} value={session.id}>{session.session_name} · {session.latitude==null||session.longitude==null||session.elevation_m==null?"site coordinates/elevation missing":Number(session.latitude).toFixed(3)+", "+Number(session.longitude).toFixed(3)+", "+Number(session.elevation_m)+" m"}</option>)}
            </select>
          </label>
          {!data.sessions.length&&<small>Create an observing session with the actual telescope latitude, longitude and elevation before saving a target measurement.</small>}
          {!!data.sessions.length&&!data.sessions.some(session=>new Date(session.started_at)<=new Date(image.captured_at)&&(!session.ended_at||new Date(session.ended_at)>=new Date(image.captured_at)))&&<small>No saved observing session covers this exposure time. Create or correct the session time range before saving.</small>}
          <b>FITS astrometry · {astrometryResults[image.id].sources.length} source(s) measured</b>
          <small>{astrometryResults[image.id].width} × {astrometryResults[image.id].height}px · BITPIX {astrometryResults[image.id].bitpix} · background {astrometryResults[image.id].background.toFixed(2)} · noise σ {astrometryResults[image.id].noiseSigma.toFixed(2)}</small>
          {astrometryResults[image.id].sources.slice(0,80).map(source=><article className="discovery-track" key={source.index}>
            <div><b>Source {source.index} · RA {source.raDeg.toFixed(7)}° · Dec {source.decDeg.toFixed(7)}°</b>
              <small>Pixel ({source.x.toFixed(2)}, {source.y.toFixed(2)}) · SNR≈{source.snr.toFixed(1)} · FWHM {source.fwhmPx.toFixed(2)} px</small>
              <small>Centroid-only uncertainty ≈{source.uncertaintyArcsec.toFixed(3)}″ · {source.coordinateFrame} · scale {source.pixelScaleArcsec.toFixed(3)}″/px</small>
            </div>
            <button type="button" disabled={busy||!image.candidate_id} onClick={()=>saveAstrometricSource(image,source,astrometrySessions[image.id])} disabled={busy||!astrometrySessions[image.id]||!image.candidate_id}>Save as candidate observation</button>
          </article>)}
          <img className="discovery-astrometry-preview" src={astrometryResults[image.id].previewUrl} alt="FITS source detection overlay with numbered centroids"/>
          <small>{astrometryResults[image.id].caveat}</small>
        </div>}
        {crossmatchResults[image.id]&&<div className="discovery-motion-results">
          <b>JPL comparison · {crossmatchResults[image.id].asteroids.length} asteroid(s), {crossmatchResults[image.id].comets.length} comet(s)</b>
          <small>Exposure: {fmt(crossmatchResults[image.id].observationTime)} · Field radius: {crossmatchResults[image.id].fieldRadiusDeg}° · Two-pass identification</small>
          {[["Asteroids",crossmatchResults[image.id].asteroids],["Comets",crossmatchResults[image.id].comets]].map(([label,items])=><div key={label}><b>{label}</b>{items.length?items.map((m,i)=><small key={i}>{m.designation} · separation {Number.isFinite(m.separationArcsec)?m.separationArcsec.toFixed(1)+"″":"not supplied"} · V {Number.isFinite(m.visualMagnitude)?m.visualMagnitude.toFixed(1):"unknown"} · RA {m.ra||"—"} / Dec {m.dec||"—"}</small>):<small>No known {label.toLowerCase()} returned in this field at the selected time and magnitude limit.</small>}</div>)}
          <small>{crossmatchResults[image.id].caveat}</small>
        </div>}
      </article>)}
    </section>
    <section className="discovery-card discovery-motion">
      <div className="discovery-card-head"><div><small>STEP 06 · MOVING-SOURCE SCREEN</small><h3>Three-frame asteroid / comet screening</h3></div><span>Pixel-space only</span></div>
      <p className="discovery-muted">Choose three sequential PNG/JPEG/WebP images of the same field. They must already be calibrated and registered to the same pixel grid. This lightweight screen searches for bright point sources with approximately linear motion. It does not classify diffuse comet comae or tails; comet morphology still needs visual review.</p>
      <div className="discovery-two"><label>Candidate category<select value={motionCandidateType} onChange={e=>setMotionCandidateType(e.target.value)}><option value="asteroid">Asteroid / minor-planet candidate</option><option value="comet">Comet candidate</option></select></label><label>Three registered image frames<input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={e=>setFrameFiles(Array.from(e.target.files||[]).slice(0,3))}/><small>{frameFiles.length} of 3 selected</small></label></div>
      {frameFiles.map((file,i)=><div className="discovery-two" key={i}><label>Frame {i+1}: {file.name}</label><label>Observation time<input type="datetime-local" value={frameTimes[i]} onChange={e=>setFrameTimes(old=>old.map((v,j)=>j===i?e.target.value:v))}/></label></div>)}
      <label className="discovery-check"><input type="checkbox" checked={framesRegistered} onChange={e=>setFramesRegistered(e.target.checked)}/> I confirm these frames are calibrated and registered to the same pixel grid.</label>
      <button type="button" disabled={motionBusy||frameFiles.length!==3||!framesRegistered} onClick={runMotionScreen}>{motionBusy?"Analysing frames…":"Run preliminary moving-source screen"}</button>
      {motionResult&&<div className="discovery-motion-results">
        <b>{motionResult.candidates.length} possible track(s)</b><small>{motionResult.width} × {motionResult.height}px · source counts {motionResult.sourceCounts.join(" / ")} · {motionResult.method}</small>
        {motionResult.candidates.map((track,i)=><article className="discovery-track" key={i}><div><b>Track {i+1}</b><small>Start {track.frame1.x}, {track.frame1.y}px → end {track.frame3.x}, {track.frame3.y}px · {track.displacementPixels}px total</small><small>Average {track.averageMotionPixelsPerSecond}px/s · linear residual {track.linearResidualPixels}px</small></div><button type="button" disabled={busy} onClick={()=>saveMotionCandidate(track,i)}>Save provisional candidate</button></article>)}
        {motionResult.scientificLimitations.map((limitation,i)=><small key={i}>• {limitation}</small>)}
      </div>}
    </section>
    <section className="discovery-card discovery-register">
      <div className="discovery-card-head"><div><small>STEP 03</small><h3>Candidate register</h3></div><button type="button" className="discovery-refresh" onClick={refresh}>Refresh records</button></div>
      <div className="discovery-filter"><label>Filter candidates<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All categories</option><option value="asteroid">Asteroids</option><option value="comet">Comets</option><option value="meteor_event">Meteor events</option></select></label><span>{loading?"Loading…":visible.length+" records"}</span></div>
      {visible.length===0&&!loading&&<p className="discovery-muted">No candidates yet. Register your first research candidate above.</p>}
      {activeCandidate&&<div className="discovery-review-controls"><b>Review selected: {activeCandidate.provisional_name}</b><label>Review decision<select value={reviewStatus} onChange={e=>setReviewStatus(e.target.value)}><option value="needs_more_data">More observations required</option><option value="false_positive">False positive</option><option value="known_object">Matched to known object</option><option value="ready_for_external_review">Unmatched — prepare for external review</option></select></label><button type="button" disabled={busy} onClick={submitReview}>Record review</button><small>Official MPC processing and designation cannot be assigned here.</small></div>}
      {visible.map(c=><article className={"discovery-candidate "+(activeCandidate?.id===c.id?"selected":"")} key={c.id} onClick={()=>setSelected(c.id)}>
        <div><b>{c.provisional_name}</b><small>{c.candidate_type.replace("_"," ")} · {c.source}</small></div>
        <div><span className={"discovery-status status-"+c.status}>{c.status.replaceAll("_"," ")}</span><small>{c.observation_count} observations · last: {fmt(c.last_observed_at)}</small></div>
      </article>)}
    </section>
    <section className="discovery-card discovery-register">
      <div className="discovery-card-head"><div><small>EVIDENCE LOG</small><h3>Recent measurements</h3></div></div>
      <div className="discovery-two">
        <label>MPC observatory code (enter only an assigned code)<input value={adesStationCode} maxLength={3} onChange={e=>setAdesStationCode(e.target.value.toUpperCase())} placeholder="Assigned 3-character code"/></label>
        <label>Astrometric reference catalogue<input value={adesCatalogue} maxLength={30} onChange={e=>setAdesCatalogue(e.target.value)} placeholder="Verified catalogue name"/></label>
      </div>
      <button type="button" disabled={!data.observations.some(o=>o.ra_deg!=null&&o.dec_deg!=null)} onClick={exportAdesDraft}>Export ADES PSV review draft</button>
      <small className="discovery-muted">Draft only. Do not invent an observatory code or catalogue. MPC schema validation and scientific review are required before submission.</small>
      {data.candidates.map(candidate=>{
        const candidateObservations=data.observations.filter(o=>o.candidate_id===candidate.id);
        const metrics=angularTrackMetrics(candidateObservations);
        if(metrics.pairs.length===0)return null;
        const fit=fitLinearApparentMotion(candidateObservations);
        const observationIds=new Set(candidateObservations.map(o=>o.id));
        const recurringMatches=Object.values(data.matches.filter(m=>m.observation_id&&observationIds.has(m.observation_id)&&m.catalogue==="NASA/JPL SB Ident target"&&m.matched_designation).reduce((acc,m)=>{
          const key=m.matched_designation;
          if(!acc[key])acc[key]={designation:key,observations:new Set(),separations:[],statuses:[]};
          acc[key].observations.add(m.observation_id);
          if(m.angular_separation_arcsec!=null)acc[key].separations.push(Number(m.angular_separation_arcsec));
          acc[key].statuses.push(m.match_status);
          return acc;
        },{})).filter(m=>m.observations.size>=2).sort((a,b)=>b.observations.size-a.observations.size);
        const last=metrics.pairs[metrics.pairs.length-1];
        return <article className="discovery-motion-results" key={"track-"+candidate.id}>
          <b>{candidate.provisional_name||"Candidate"} · provisional angular motion</b>
          <span>{metrics.observationCount} measured positions · baseline {(metrics.baselineSeconds/60).toFixed(1)} min</span>
          <span>Latest interval: {last.separationArcsec.toFixed(3)}″ over {(last.elapsedSeconds/60).toFixed(2)} min</span>
          <span>Apparent rate: {last.rateArcsecPerMinute.toFixed(3)}″/min · position angle {last.positionAngleDeg.toFixed(1)}°</span>
          <span>{last.combinedCentroidUncertaintyArcsec==null?"Combined centroid uncertainty unavailable":"Combined centroid-only uncertainty "+last.combinedCentroidUncertaintyArcsec.toFixed(3)+"″"}</span>
          {recurringMatches.length>0&&<div className="discovery-track">
            <b>Repeated JPL predicted objects across exposures</b>
            {recurringMatches.map(match=><span key={match.designation}>{match.designation} · {match.observations.size} separate exposures · {match.statuses.filter(x=>x==="possible_match").length} within provisional tolerance · separations {match.separations.map(x=>x.toFixed(2)+"″").join(", ")}</span>)}
            <small>Repeated catalogue association is a stronger screening clue, not confirmation. Review each exposure, timing, observer coordinates and full error budget independently.</small>
          </div>}
          {fit.status==="preliminary_linear_fit"&&<div className="discovery-track">
            <b>Orbit-fitting preparation · weighted linear gnomonic sky-plane fit</b>
            <span>East {fit.eastRateArcsecPerMinute.toFixed(4)}″/min · North {fit.northRateArcsecPerMinute.toFixed(4)}″/min</span>
            <span>Fit residual RMS {fit.rmsResidualArcsec.toFixed(3)}″ · {fit.count} positions · {fit.baselineMinutes.toFixed(1)} min baseline</span>
            <small>{fit.caveat}</small>
          </div>}
          <small>Preliminary spherical-coordinate difference only. Not an orbit, not a confirmed moving object, and not a substitute for time-standard, WCS and systematic-error validation.</small>
        </article>;
      })}
      {data.observations.slice(0,30).map(o=>{
        const session=data.sessions.find(x=>x.id===o.session_id);
        const targetMatches=data.matches.filter(m=>m.observation_id===o.id&&m.catalogue==="NASA/JPL SB Ident target");
        const canQuery=o.ra_deg!=null&&o.dec_deg!=null&&o.coordinate_frame==="ICRS"&&session?.latitude!=null&&session?.longitude!=null&&session?.elevation_m!=null;
        return <article className="discovery-measurement" key={o.id}>
          <b>{data.candidates.find(c=>c.id===o.candidate_id)?.provisional_name||"Candidate"}</b>
          <span>{fmt(o.observed_at)}</span>
          <span>{o.ra_deg==null?"RA/Dec not recorded":o.ra_deg.toFixed(7)+"°, "+o.dec_deg.toFixed(7)+"°"}</span>
          <span>{o.positional_uncertainty_arcsec==null?"Uncertainty not recorded":"±"+o.positional_uncertainty_arcsec+" arcsec (centroid estimate)"}</span>
          <span>{o.coordinate_frame||"unspecified"} · {session?.site_name||session?.session_name||"No observing session"}</span>
          <button type="button" disabled={!canQuery||targetCrossmatchBusy===o.id} onClick={()=>crossmatchObservation(o)}>{targetCrossmatchBusy===o.id?"Comparing with JPL…":"Compare this measured target with JPL"}</button>
          {!canQuery&&<small>Requires ICRS coordinates and a linked observing session with actual latitude, longitude and telescope elevation.</small>}
          {targetMatches.map(m=><div className="discovery-track" key={m.id}>
            <b>{m.matched_designation||"No close known-object candidate in the search window"} · {m.match_status.replaceAll("_"," ")}</b>
            {m.angular_separation_arcsec!=null&&<small>Measured-to-predicted separation: {Number(m.angular_separation_arcsec).toFixed(3)} arcsec</small>}
            {m.response_metadata?.predictedRaDeg!=null&&<small>Predicted ICRF: RA {Number(m.response_metadata.predictedRaDeg).toFixed(7)}° · Dec {Number(m.response_metadata.predictedDecDeg).toFixed(7)}°</small>}
            {m.response_metadata?.visualMagnitude!=null&&<small>Predicted V magnitude: {m.response_metadata.visualMagnitude}</small>}
            {m.response_metadata?.provisionalToleranceArcsec!=null&&<small>Screening tolerance: {m.response_metadata.provisionalToleranceArcsec} arcsec</small>}
            {m.response_metadata?.jplPredictionTimeUtc&&<small>JPL prediction UTC: {fmt(m.response_metadata.jplPredictionTimeUtc)} · timestamp rounding {m.response_metadata.timestampRoundingOffsetMs} ms</small>}
            <small>{m.response_metadata?.caveat||"A possible match is not confirmation of identity."}</small>
          </div>)}
        </article>;
      })}
      {data.observations.length===0&&<p className="discovery-muted">Measurements will appear here after the first observation is saved.</p>}
    </section>
    <footer className="discovery-footer">Coordinates use degrees in the ICRS/J2000-compatible entry convention only when the observer's source supports that frame. Record the actual reference frame in notes until frame-aware astrometry import is implemented. Never submit these manually entered records to the MPC as validated astrometry without independent quality review.</footer>
  </main>;
}
