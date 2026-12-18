import { withAstronomyContract } from "../../lib/astronomy-contract.js";
const NASA_API = "https://api.nasa.gov/neo/rest/v1/feed";
function isoDate(date) { return date.toISOString().slice(0, 10); }
export default async function handler(req, res) {
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ error: "Method not allowed" }); }
  const days = Math.max(1, Math.min(7, Number.parseInt(req.query?.days || "7", 10) || 7));
  const start = new Date(), end = new Date(start.getTime() + (days - 1) * 86400000);
  const url = new URL(NASA_API);
  url.searchParams.set("start_date", isoDate(start)); url.searchParams.set("end_date", isoDate(end));
  url.searchParams.set("api_key", process.env.NASA_API_KEY || "DEMO_KEY");
  try {
    const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error(response.status === 429 ? "NASA API rate limit reached. Try again later." : `NASA NeoWs returned HTTP ${response.status}.`);
    const payload = await response.json();
    const items = Object.values(payload.near_earth_objects || {}).flat().map((neo) => {
      const approach = (neo.close_approach_data || []).slice().sort((a,b) => new Date(a.close_approach_date_full || a.close_approach_date) - new Date(b.close_approach_date_full || b.close_approach_date))[0] || {};
      return { id: neo.id, designation: neo.designation || neo.name, name: neo.name, nasaJplUrl: neo.nasa_jpl_url,
        absoluteMagnitude: neo.absolute_magnitude_h ?? null,
        estimatedDiameterKm: { min: neo.estimated_diameter?.kilometers?.estimated_diameter_min ?? null, max: neo.estimated_diameter?.kilometers?.estimated_diameter_max ?? null },
        potentiallyHazardous: Boolean(neo.is_potentially_hazardous_asteroid),
        closeApproach: { date: approach.close_approach_date || null, dateTime: approach.close_approach_date_full || null, epoch: approach.epoch_date_close_approach || null,
          relativeVelocityKmS: Number(approach.relative_velocity?.kilometers_per_second) || null, missDistanceKm: Number(approach.miss_distance?.kilometers) || null,
          missDistanceAu: Number(approach.miss_distance?.astronomical) || null, orbitingBody: approach.orbiting_body || null } };
    }).sort((a,b) => (a.closeApproach.epoch || 0) - (b.closeApproach.epoch || 0));
    res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=3600");
    const fetchedAt=new Date().toISOString();
    return res.status(200).json(withAstronomyContract({ source:"NASA Near Earth Object Web Service (NeoWs)",sourceUrl:"https://api.nasa.gov/neo/",fetchedAt,window:{start:isoDate(start),end:isoDate(end),days},count:items.length,items },{provider:"NASA/JPL Near-Earth Object Web Service",temporalBasis:"published close-approach predictions within the requested UTC date window",epoch:{start:isoDate(start),end:isoDate(end)},units:{estimatedDiameterKm:"km",relativeVelocityKmS:"km/s",missDistanceKm:"km",missDistanceAu:"AU","closeApproach.epoch":"Unix milliseconds"},uncertainty:"This feed response does not expose orbit covariance or close-approach uncertainty.",limitations:["Potentially hazardous is NASA's classification flag, not an impact prediction.","Only the nearest returned close-approach record per object is shown.","The requested window is UTC and limited to seven days."]}));
  } catch(error) { console.error("OrbitScope NASA NEO feed failed:",error.message); return res.status(502).json({error:error.message || "NASA NEO feed is temporarily unavailable."}); }
}