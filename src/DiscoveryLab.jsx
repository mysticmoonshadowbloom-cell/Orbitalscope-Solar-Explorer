import React, { useEffect, useMemo, useState } from "react";
import "./discovery-lab.css";
import DiscoveryImageIntake from "./DiscoveryImageIntake.jsx";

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
  async function refresh() {
    setLoading(true); setError("");
    try { const result = await request("/api/discovery"); setData(result); }
    catch(e) { setError(e.message); }
    finally { setLoading(false); }
  }
  useEffect(()=>{ refresh(); },[]);
  const visible = useMemo(()=>data.candidates.filter(c=>filter==="all"||c.candidate_type===filter),[data.candidates,filter]);
  const activeCandidate = data.candidates.find(c=>c.id===selected) || visible[0] || null;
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
      <div className="discovery-mode"><b>PRIVATE RESEARCH</b><span>Preview foundation · Manual measurements</span></div>
    </header>
    <div className="discovery-notice"><b>Scientific status:</b> Candidate logging is implemented. Automated plate solving, image upload/storage, moving-object detection, MPC cross-matching and orbit fitting are not yet enabled. A saved candidate is not an official discovery.</div>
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
    <DiscoveryImageIntake candidates={data.candidates} />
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
      {data.observations.slice(0,30).map(o=><article className="discovery-measurement" key={o.id}><b>{data.candidates.find(c=>c.id===o.candidate_id)?.provisional_name||"Candidate"}</b><span>{fmt(o.observed_at)}</span><span>{o.ra_deg==null?"RA/Dec not recorded":o.ra_deg.toFixed(6)+"°, "+o.dec_deg.toFixed(6)+"°"}</span><span>{o.positional_uncertainty_arcsec==null?"Uncertainty not recorded":"±"+o.positional_uncertainty_arcsec+" arcsec"}</span><span>{o.coordinate_frame||"unspecified"} · {o.equinox||"equinox not recorded"}</span></article>)}
      {data.observations.length===0&&<p className="discovery-muted">Measurements will appear here after the first observation is saved.</p>}
    </section>
    <footer className="discovery-footer">Coordinates use degrees in the ICRS/J2000-compatible entry convention only when the observer's source supports that frame. Record the actual reference frame in notes until frame-aware astrometry import is implemented. Never submit these manually entered records to the MPC as validated astrometry without independent quality review.</footer>
  </main>;
}
