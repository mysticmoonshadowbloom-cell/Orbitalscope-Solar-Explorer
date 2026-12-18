import React, { useEffect, useState } from "react";
import "./nasa.css";

async function loadJson(path) {
  const response = await fetch(path, { headers: { Accept: "application/json" } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status})`);
  return payload;
}

function Panel({ title, eyebrow, children, action }) {
  return <section className="nasa-panel">
    <div className="nasa-panel-head"><div><span>{eyebrow}</span><h2>{title}</h2></div>{action}</div>
    {children}
  </section>;
}

export default function NasaResearch() {
  const [apod, setApod] = useState([]);
  const [planets, setPlanets] = useState([]);
  const [images, setImages] = useState([]);
  const [storms, setStorms] = useState([]);
  const [imageQuery, setImageQuery] = useState("nebula");
  const [busy, setBusy] = useState(true);
  const [imageBusy, setImageBusy] = useState(false);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      loadJson("/api/nasa/apod"),
      loadJson("/api/nasa/exoplanets"),
      loadJson("/api/nasa/images?q=nebula"),
      loadJson("/api/nasa/space-weather")
    ]).then((results) => {
      if (!active) return;
      const nextErrors = {};
      if (results[0].status === "fulfilled") setApod(results[0].value.items || []);
      else nextErrors.apod = results[0].reason?.message || "APOD unavailable";
      if (results[1].status === "fulfilled") setPlanets(results[1].value.items || []);
      else nextErrors.planets = results[1].reason?.message || "Exoplanet Archive unavailable";
      if (results[2].status === "fulfilled") setImages(results[2].value.items || []);
      else nextErrors.images = results[2].reason?.message || "NASA Image Library unavailable";
      if (results[3].status === "fulfilled") setStorms(results[3].value.items || []);
      else nextErrors.storms = results[3].reason?.message || "DONKI unavailable";
      setErrors(nextErrors);
      setBusy(false);
    });
    return () => { active = false; };
  }, []);

  async function searchImages(event) {
    event.preventDefault();
    setImageBusy(true);
    try {
      const result = await loadJson("/api/nasa/images?q=" + encodeURIComponent(imageQuery));
      setImages(result.items || []);
      setErrors((old) => ({ ...old, images: "" }));
    } catch (error) {
      setErrors((old) => ({ ...old, images: error.message }));
    } finally {
      setImageBusy(false);
    }
  }

  return <div className="nasa-research">
    <div className="nasa-intro">
      <span>NASA · JPL · PUBLIC SCIENCE DATA</span>
      <h1>NASA Research Desk</h1>
      <p>Explore NASA astronomy images, exoplanet measurements and published space-weather notifications. Every record links back to its source.</p>
      <div className="nasa-status">{busy ? "Connecting to NASA data services…" : "Feed check complete"} <i/> Cached data refreshes automatically.</div>
    </div>

    <Panel eyebrow="NASA SCIENCE · APOD" title="Astronomy Picture of the Day" action={<a href="https://science.nasa.gov/apod/" target="_blank" rel="noreferrer">NASA APOD ↗</a>}>
      {errors.apod && <p className="nasa-error">{errors.apod}</p>}
      {apod.length === 0 && busy ? <p className="nasa-muted">Loading recent NASA astronomy entries…</p> : <div className="nasa-apod-grid">
        {apod.map((item, index) => <article className="nasa-apod" key={item.date || index}>
          {item.imageUrl && <a href={item.pageUrl} target="_blank" rel="noreferrer"><img src={item.imageUrl} alt={item.title} loading="lazy"/></a>}
          <div><small>{item.date || "NASA APOD"}</small><h3>{item.title}</h3><p>{String(item.explanation || "").replace(/<[^>]*>/g, " ").slice(0, 260)}{String(item.explanation || "").length > 260 ? "…" : ""}</p><a href={item.pageUrl} target="_blank" rel="noreferrer">Open NASA article ↗</a>{item.credit && <small className="nasa-credit">Credit: {item.credit}</small>}</div>
        </article>)}
      </div>}
    </Panel>

    <div className="nasa-two-col">
      <Panel eyebrow="NASA EXOPLANET ARCHIVE" title="Recently catalogued worlds" action={<a href="https://exoplanetarchive.ipac.caltech.edu/" target="_blank" rel="noreferrer">Archive ↗</a>}>
        {errors.planets && <p className="nasa-error">{errors.planets}</p>}
        <div className="nasa-table-wrap"><table className="nasa-table"><thead><tr><th>Planet</th><th>Method</th><th>Year</th><th>Radius (R⊕)</th><th>Period (days)</th></tr></thead><tbody>
          {planets.map((p, i) => <tr key={p.pl_name || i}><td><a href={"https://exoplanetarchive.ipac.caltech.edu/overview/" + encodeURIComponent(p.pl_name || "")} target="_blank" rel="noreferrer">{p.pl_name}</a><small>{p.hostname}</small></td><td>{p.discoverymethod || "—"}</td><td>{p.disc_year ?? "—"}</td><td>{p.pl_rade ?? "—"}</td><td>{p.pl_orbper ?? "—"}</td></tr>)}
        </tbody></table></div>
        <p className="nasa-footnote">Missing values are shown as —. Mass/radius measurements and discovery methods depend on the published archive record.</p>
      </Panel>

      <Panel eyebrow="NASA CCMC · DONKI" title="Space-weather notifications" action={<a href="https://ccmc.gsfc.nasa.gov/tools/DONKI/" target="_blank" rel="noreferrer">DONKI ↗</a>}>
        {errors.storms && <p className="nasa-error">{errors.storms}</p>}
        {storms.length === 0 && !errors.storms ? <p className="nasa-muted">{busy ? "Loading recent notifications…" : "No notifications were returned for this window."}</p> : <div className="nasa-storm-list">
          {storms.slice(0, 8).map((s, i) => <article key={s.id || i}><span>{s.type}</span><div><b>{s.time ? new Date(s.time).toLocaleString() : "Time not supplied"}</b><p>{String(s.body || "").replace(/<[^>]*>/g, " ").slice(0, 170)}</p><a href={s.link} target="_blank" rel="noreferrer">Open DONKI record ↗</a></div></article>)}
        </div>}
        <p className="nasa-footnote">Published notifications are historical records, not forecasts or alerts of future geomagnetic conditions.</p>
      </Panel>
    </div>

    <Panel eyebrow="NASA IMAGE AND VIDEO LIBRARY" title="Search NASA media" action={<a href="https://images.nasa.gov/" target="_blank" rel="noreferrer">NASA Images ↗</a>}>
      <form className="nasa-search" onSubmit={searchImages}><input value={imageQuery} onChange={(event) => setImageQuery(event.target.value)} aria-label="Search NASA images" placeholder="Search nebula, Mars, Webb, Apollo…"/><button disabled={imageBusy || !imageQuery.trim()}>{imageBusy ? "Searching…" : "Search"}</button></form>
      {errors.images && <p className="nasa-error">{errors.images}</p>}
      <div className="nasa-image-grid">{images.map((item, i) => <a className="nasa-image-card" key={item.nasaId || i} href={item.pageUrl} target="_blank" rel="noreferrer">
        {item.imageUrl ? <img src={item.imageUrl} alt={item.title} loading="lazy"/> : <div className="nasa-image-placeholder">NASA MEDIA</div>}
        <b>{item.title}</b><small>{[item.center, item.dateCreated?.slice(0, 10)].filter(Boolean).join(" · ")}</small>
      </a>)}</div>
      <p className="nasa-footnote">Review the original catalog record and NASA media reuse guidance before republishing any image. Copyright and credit requirements can differ by asset.</p>
    </Panel>

    <div className="nasa-sources"><b>Scientific sources</b><a href="https://api.nasa.gov/" target="_blank" rel="noreferrer">NASA Open APIs</a><a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">JPL Horizons</a><a href="https://images.nasa.gov/" target="_blank" rel="noreferrer">NASA Image Library</a></div>
  </div>;
}
