import React, { useMemo, useState } from "react";

const MAX_BYTES = 100 * 1024 * 1024;
const FITS_TYPES = new Set([".fits", ".fit", ".fts"]);
const getExt = (name) => (name.match(/\.[^.]+$/)?.[0] || "").toLowerCase();
function parseFitsHeader(buffer) {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder("ascii");
  let end = -1;
  const cards = [];
  for (let offset = 0; offset + 80 <= bytes.length; offset += 80) {
    const card = decoder.decode(bytes.subarray(offset, offset + 80));
    cards.push(card);
    if (card.slice(0, 8).trim() === "END") { end = offset + 80; break; }
  }
  if (end < 0) throw new Error("FITS header is incomplete or has no END card.");
  const values = {};
  for (const card of cards) {
    const key = card.slice(0, 8).trim();
    if (!key || key === "END" || card[8] !== "=") continue;
    const raw = card.slice(10).split("/")[0].trim();
    values[key] = raw.startsWith("'") ? raw.replace(/^'/, "").replace(/'\s*$/, "").trim() : raw;
  }
  const required = ["SIMPLE", "BITPIX", "NAXIS"];
  const missing = required.filter(k => values[k] === undefined);
  if (missing.length) throw new Error("Missing required FITS keywords: " + missing.join(", "));
  if (values.SIMPLE !== "T") throw new Error("SIMPLE is not T; this is not a standard primary FITS HDU.");
  const bitpix = Number(values.BITPIX), naxis = Number(values.NAXIS);
  if (![8, 16, 32, 64, -32, -64].includes(bitpix) || !Number.isInteger(naxis) || naxis < 0 || naxis > 9) {
    throw new Error("Invalid BITPIX or NAXIS value.");
  }
  const axes = Array.from({ length: naxis }, (_, i) => Number(values["NAXIS" + (i + 1)]));
  if (axes.some(v => !Number.isSafeInteger(v) || v < 0)) throw new Error("Invalid FITS axis dimensions.");
  const wcsKeys = ["CTYPE1", "CTYPE2", "CRVAL1", "CRVAL2", "CRPIX1", "CRPIX2", "CD1_1", "CD1_2", "CD2_1", "CD2_2", "CDELT1", "CDELT2"];
  const wcs = Object.fromEntries(wcsKeys.filter(k => values[k] !== undefined).map(k => [k, values[k]]));
  const hasCelestialWcs = Boolean(values.CTYPE1 && values.CTYPE2 && values.CRVAL1 !== undefined && values.CRVAL2 !== undefined);
  return {
    headerBytes: Math.ceil(end / 2880) * 2880,
    cards: cards.length,
    bitpix,
    naxis,
    axes,
    dateObs: values.DATE_OBS || values.DATEOBS || null,
    exposureSeconds: values.EXPTIME || values.EXPOSURE || null,
    object: values.OBJECT || null,
    telescope: values.TELESCOP || null,
    instrument: values.INSTRUME || null,
    hasCelestialWcs,
    wcs,
    raDeg: hasCelestialWcs ? Number(values.CRVAL1) : null,
    decDeg: hasCelestialWcs ? Number(values.CRVAL2) : null
  };
}
async function sha256(file) {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}
export default function DiscoveryImageIntake({ candidates = [] }) {
  const [candidateId, setCandidateId] = useState("");
  const [file, setFile] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const options = useMemo(() => candidates, [candidates]);
  async function inspect(selected) {
    setFile(selected); setAnalysis(null); setError(""); setNotice("");
    if (!selected) return;
    if (selected.size <= 0 || selected.size > MAX_BYTES) {
      setError("Choose a non-empty file no larger than 100 MB."); return;
    }
    const ext = getExt(selected.name);
    const type = selected.type || "application/octet-stream";
    try {
      const digest = await sha256(selected);
      let details = { format: "Unrecognised / raw file", sha256: digest, bytes: selected.size };
      if (FITS_TYPES.has(ext)) {
        const header = parseFitsHeader(await selected.slice(0, Math.min(selected.size, 1024 * 1024)).arrayBuffer());
        details = { ...details, format: "FITS primary HDU", ...header };
      } else if (type === "image/png" || type === "image/jpeg" || type === "image/webp") {
        const bitmap = await createImageBitmap(selected);
        details = { ...details, format: type, width: bitmap.width, height: bitmap.height };
        bitmap.close();
      } else {
        throw new Error("Supported formats for this intake are FITS (.fits/.fit/.fts), PNG, JPEG and WebP.");
      }
      setAnalysis(details);
    } catch (e) { setError(e.message || "Unable to inspect this file."); }
  }
  async function register() {
    if (!file || !analysis || !candidateId) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/discovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "image_metadata", candidateId, fileName: file.name, mediaType: file.type || "application/fits",
          byteSize: file.size, sha256: analysis.sha256, capturedAt: analysis.dateObs || null,
          metadata: analysis
        })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Could not register image metadata.");
      setNotice("Image metadata registered in your private Discovery Lab. The original file has not been uploaded; it remains on this device.");
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <section className="discovery-card discovery-register" style={{ marginTop: 18 }}>
    <div className="discovery-card-head"><div><small>IMAGE INTAKE · LOCAL INSPECTION</small><h3>Inspect an observation image</h3></div><span>Private metadata</span></div>
    <p className="discovery-muted">Inspect FITS headers or raster-image dimensions on this device. A SHA-256 checksum is calculated when browser cryptography is available. No original image is transmitted by this tool.</p>
    <label>Link to candidate<select value={candidateId} onChange={e=>setCandidateId(e.target.value)}><option value="">Select a candidate</option>{options.map(c=><option key={c.id} value={c.id}>{c.provisional_name} · {c.candidate_type}</option>)}</select></label>
    <label>Choose FITS / PNG / JPEG / WebP file<input type="file" accept=".fits,.fit,.fts,.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" onChange={e=>inspect(e.target.files?.[0] || null)}/></label>
    {file&&<p className="discovery-muted">{file.name} · {(file.size / 1048576).toFixed(2)} MiB</p>}
    {error&&<p className="discovery-error" role="alert">{error}</p>}
    {notice&&<p className="discovery-success" role="status">{notice}</p>}
    {analysis&&<div className="discovery-image-results">
      <b>{analysis.format}</b>
      <div className="discovery-two"><span>SHA-256: <code>{analysis.sha256 || "Unavailable"}</code></span><span>File size: {analysis.bytes.toLocaleString()} bytes</span></div>
      {analysis.naxis!==undefined&&<>
        <span>FITS axes: {analysis.axes.join(" × ") || "No image axes"} · BITPIX: {analysis.bitpix}</span>
        <span>Observation time: {analysis.dateObs || "DATE-OBS not found"}</span>
        <span>Exposure: {analysis.exposureSeconds ? analysis.exposureSeconds+" s" : "Not recorded"}</span>
        <span>Instrument: {analysis.instrument || "Not recorded"} · Telescope: {analysis.telescope || "Not recorded"}</span>
        <span>Celestial WCS keywords: {analysis.hasCelestialWcs ? "Present — requires independent plate-solution validation" : "Not present / incomplete"}</span>
        {analysis.hasCelestialWcs&&<span>CRVAL reference position: {analysis.raDeg}°, {analysis.decDeg}°</span>}
      </>}
      {analysis.width&&<span>Raster dimensions: {analysis.width} × {analysis.height} pixels</span>}
    </div>}
    <button type="button" disabled={!analysis||!candidateId||busy} onClick={register}>{busy?"Registering…":"Register image metadata"}</button>
    <small className="discovery-muted">This is header inspection, not plate solving or moving-object detection. FITS compressed files and multi-extension processing are not supported in this initial intake.</small>
  </section>;
}
