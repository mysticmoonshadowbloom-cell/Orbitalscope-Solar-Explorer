import { getAuthenticatedUser, withUserTransaction } from "../lib/user-db.js";

const jsonBody = (body) => typeof body === "string" ? JSON.parse(body) : body || {};
const isoDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

export default async function handler(req, res) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Authentication required" });

    if (req.method === "GET") {
      const data = await withUserTransaction(user.id, async (db) => {
        const [candidates, sessions, observations] = await Promise.all([
          db.query(`select c.id, c.candidate_type, c.provisional_name, c.status, c.source,
                          c.external_designation, c.first_detected_at, c.notes, c.created_at, c.updated_at,
                          count(o.id)::int as observation_count,
                          max(o.observed_at) as last_observed_at
                   from discovery_candidates c
                   left join discovery_observations o on o.candidate_id = c.id and o.user_id = c.user_id
                   where c.user_id = $1
                   group by c.id
                   order by c.updated_at desc limit 100`, [user.id]),
          db.query(`select id, session_name, site_name, latitude, longitude, elevation_m,
                          instrument, camera, started_at, ended_at, conditions, created_at
                   from discovery_sessions where user_id = $1 order by started_at desc limit 50`, [user.id]),
          db.query(`select id, candidate_id, session_id, observed_at, ra_deg, dec_deg,
                          positional_uncertainty_arcsec, magnitude, photometric_band, coordinate_frame, equinox,
                          measurement_method, source_reference, notes, created_at
                   from discovery_observations where user_id = $1 order by observed_at desc limit 200`, [user.id])
        ]);
        return { candidates: candidates.rows, sessions: sessions.rows, observations: observations.rows };
      });
      return res.status(200).json({ ...data, private: true, schemaVersion: "discovery.v1" });
    }

    if (req.method === "POST") {
      const body = jsonBody(req.body);
      const action = String(body.action || "");
      if (action === "candidate") {
        const type = String(body.candidateType || "");
        const name = String(body.provisionalName || "").trim().slice(0, 120);
        const allowed = ["asteroid", "comet", "meteor_event"];
        if (!allowed.includes(type) || !name) return res.status(400).json({ error: "A valid candidateType and provisionalName are required" });
        const source = String(body.source || "manual").slice(0, 80);
        const firstDetectedAt = body.firstDetectedAt ? isoDate(body.firstDetectedAt) : null;
        if (body.firstDetectedAt && !firstDetectedAt) return res.status(400).json({ error: "firstDetectedAt must be a valid date" });
        const row = await withUserTransaction(user.id, async (db) => {
          const result = await db.query(
            `insert into discovery_candidates (user_id, candidate_type, provisional_name, source, first_detected_at, notes)
             values ($1,$2,$3,$4,$5,$6)
             returning id, candidate_type, provisional_name, status, source, first_detected_at, notes, created_at`,
            [user.id, type, name, source, firstDetectedAt, String(body.notes || "").slice(0, 3000) || null]
          );
          return result.rows[0];
        });
        return res.status(201).json({ candidate: row });
      }

      if (action === "observation") {
        const candidateId = String(body.candidateId || "");
        const sessionId = body.sessionId ? String(body.sessionId) : null;
        const observedAt = isoDate(body.observedAt);
        if (!/^[0-9a-f-]{36}$/i.test(candidateId) || (sessionId && !/^[0-9a-f-]{36}$/i.test(sessionId)) || !observedAt) return res.status(400).json({ error: "Valid candidateId and observedAt are required" });
        const optionalNumber = (value) => value === "" || value === null || value === undefined ? null : Number(value);
        const ra = optionalNumber(body.raDeg), dec = optionalNumber(body.decDeg), uncertainty = optionalNumber(body.uncertaintyArcsec), magnitude = optionalNumber(body.magnitude);
        const coordinateFrame = ["ICRS","FK5","apparent","unspecified"].includes(body.coordinateFrame) ? body.coordinateFrame : "unspecified";
        const equinox = String(body.equinox || "").trim().slice(0,40) || null;
        if ((ra !== null && (!Number.isFinite(ra) || ra < 0 || ra >= 360)) ||
            (dec !== null && (!Number.isFinite(dec) || dec < -90 || dec > 90)) ||
            ((ra === null) !== (dec === null)) ||
            (uncertainty !== null && (!Number.isFinite(uncertainty) || uncertainty < 0)) ||
            (magnitude !== null && !Number.isFinite(magnitude))) {
          return res.status(400).json({ error: "Check RA (0–360°), Dec (−90–90°), uncertainty and magnitude values" });
        }
        const row = await withUserTransaction(user.id, async (db) => {
          const owned = await db.query("select id from discovery_candidates c where c.id = $1::uuid and c.user_id = $2 and ($3::uuid is null or exists (select 1 from discovery_sessions s where s.id = $3::uuid and s.user_id = $2))", [candidateId, user.id, sessionId]);
          if (!owned.rowCount) return null;
          const result = await db.query(
            `insert into discovery_observations
             (user_id,candidate_id,session_id,observed_at,ra_deg,dec_deg,positional_uncertainty_arcsec,magnitude,photometric_band,coordinate_frame,equinox,measurement_method,source_reference,notes)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
             returning id,candidate_id,session_id,observed_at,ra_deg,dec_deg,positional_uncertainty_arcsec,magnitude,photometric_band,coordinate_frame,equinox,measurement_method,source_reference,notes`,
            [user.id,candidateId,sessionId,observedAt,ra,dec,uncertainty,magnitude,String(body.band || "").slice(0,20)||null,coordinateFrame,equinox,
             String(body.method || "manual").slice(0,60),String(body.sourceReference || "").slice(0,500)||null,String(body.notes || "").slice(0,2000)||null]
          );
          await db.query("update discovery_candidates set updated_at = now(), status = case when status = 'detected' then 'awaiting_review' else status end where id = $1::uuid and user_id = $2", [candidateId,user.id]);
          return result.rows[0];
        });
        if (!row) return res.status(404).json({ error: "Candidate not found in your private workspace" });
        return res.status(201).json({ observation: row });
      }

      if (action === "session") {
        const name = String(body.sessionName || "").trim().slice(0,120);
        const startedAt = isoDate(body.startedAt);
        if (!name || !startedAt) return res.status(400).json({ error: "sessionName and a valid startedAt are required" });
        const num = (v) => v === "" || v === null || v === undefined ? null : Number(v);
        const lat = num(body.latitude), lon = num(body.longitude), elevation = num(body.elevationM);
        if ((lat !== null && (!Number.isFinite(lat)||lat < -90||lat > 90)) || (lon !== null && (!Number.isFinite(lon)||lon < -180||lon > 180)) || (elevation !== null && !Number.isFinite(elevation))) {
          return res.status(400).json({ error: "Invalid observing-site coordinates or elevation" });
        }
        const row = await withUserTransaction(user.id, async (db) => {
          const result = await db.query(
            `insert into discovery_sessions (user_id,session_name,site_name,latitude,longitude,elevation_m,instrument,camera,started_at,conditions)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
             returning id,session_name,site_name,latitude,longitude,elevation_m,instrument,camera,started_at,conditions,created_at`,
            [user.id,name,String(body.siteName||"").slice(0,120)||null,lat,lon,elevation,String(body.instrument||"").slice(0,160)||null,
             String(body.camera||"").slice(0,160)||null,startedAt,JSON.stringify(body.conditions&&typeof body.conditions==="object"?body.conditions:{})]
          );
          return result.rows[0];
        });
        return res.status(201).json({ session: row });
      }

      if (action === "review") {
        const candidateId = String(body.candidateId || "");
        const reviewStatus = String(body.reviewStatus || "");
        const allowed = ["needs_more_data", "false_positive", "known_object", "ready_for_external_review"];
        if (!/^[0-9a-f-]{36}$/i.test(candidateId) || !allowed.includes(reviewStatus)) {
          return res.status(400).json({ error: "Valid candidateId and reviewStatus are required" });
        }
        const candidateStatus = {
          needs_more_data: "follow_up_required",
          false_positive: "false_positive",
          known_object: "known_object",
          ready_for_external_review: "unmatched_candidate"
        }[reviewStatus];
        const result = await withUserTransaction(user.id, async (db) => {
          const owned = await db.query("select id from discovery_candidates where id = $1::uuid and user_id = $2", [candidateId, user.id]);
          if (!owned.rowCount) return null;
          const review = await db.query(
            "insert into discovery_reviews (user_id,candidate_id,review_status,review_notes) values ($1,$2,$3,$4) returning id,review_status,review_notes,created_at",
            [user.id,candidateId,reviewStatus,String(body.reviewNotes || "").slice(0,2000)||null]
          );
          await db.query("update discovery_candidates set status = $1, updated_at = now() where id = $2::uuid and user_id = $3", [candidateStatus,candidateId,user.id]);
          return review.rows[0];
        });
        if (!result) return res.status(404).json({ error: "Candidate not found in your private workspace" });
        return res.status(201).json({ review: result, candidateStatus });
      }
      return res.status(400).json({ error: "Unknown discovery action" });
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    console.error("Discovery Lab API error:", error.message);
    return res.status(500).json({ error: "Unable to process Discovery Lab request" });
  }
}
