import { Pool } from "pg";
import { getAuthenticatedUser, withUserTransaction } from "../lib/user-db.js";

let pool;
function getPool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured");
  if (!pool) {
    const databaseUrl = new URL(process.env.DATABASE_URL);
    databaseUrl.searchParams.set("sslmode", "verify-full");
    pool = new Pool({ connectionString: databaseUrl.toString(), max: 2, idleTimeoutMillis: 5000, connectionTimeoutMillis: 5000, ssl: { rejectUnauthorized: true } });
  }
  return pool;
}

export default async function handler(req, res) {
  const requestUrl = new URL(req.url || "/", `https://${req.headers.host || "localhost"}`);
  const resource = req.query?.resource || requestUrl.searchParams.get("resource");
  if (resource === "recovery") return recoveryHandler(req, res);
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const result = await getPool().query(`
      select
        to_regclass('public.user') is not null as auth_schema_ready,
        to_regclass('public.orbit_saved_objects') is not null as workspace_schema_ready
    `);
    const ready = result.rows[0].auth_schema_ready && result.rows[0].workspace_schema_ready;
    res.status(ready ? 200 : 503).json({
      status: ready ? "ok" : "migration_required",
      service: "orbitscope-api",
      database: "connected",
      schema: ready ? "ready" : "pending",
      requiredMigration: ready ? null : "database/migrations/001_better_auth_and_user_data.sql"
    });
  } catch (error) {
    console.error("OrbitScope health check failed:", error.message);
    res.status(503).json({ status: "degraded", service: "orbitscope-api", database: "unavailable" });
  }
}

const bodyOf = (body) => typeof body === "string" ? JSON.parse(body) : body || {};
const iso = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
const numberOrNull = (value) => value === "" || value === null || value === undefined ? null : Number(value);
const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;

async function recoveryHandler(req, res) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Authentication required" });

    if (req.method === "GET") {
      const result = await withUserTransaction(user.id, async (db) => {
        const [reports, sightings] = await Promise.all([
          db.query(
            `select id,event_type,event_time,event_time_local,timezone_offset_minutes,
                    estimated_fall_latitude,estimated_fall_longitude,planning_radius_km,
                    observer_latitude,observer_longitude,observer_gps_accuracy_m,evidence_notes,created_at
             from meteorite_recovery_reports
             where user_id=$1 order by event_time desc limit 500`,
            [user.id]
          ),
          db.query(
            `select id,witness_label,observed_at,observed_time_local,timezone_offset_minutes,
                    observer_latitude,observer_longitude,observer_altitude_m,azimuth_true_north_deg,elevation_deg,
                    duration_seconds,observation_notes,created_at
             from fireball_witness_observations
             where user_id=$1 order by observed_at desc limit 1000`,
            [user.id]
          )
        ]);
        return { reports: reports.rows, sightings: sightings.rows };
      });
      return res.status(200).json({ ...result, private: true });
    }

    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Method not allowed" });
    }

    const body = bodyOf(req.body);
    const timezoneOffsetMinutes = Number(body.timezoneOffsetMinutes);
    if (!Number.isInteger(timezoneOffsetMinutes) || timezoneOffsetMinutes < -840 || timezoneOffsetMinutes > 840) {
      return res.status(400).json({ error: "A valid browser timezone offset is required." });
    }

    if (body.action === "report") {
      const eventTime = iso(body.eventTime);
      const latitude = Number(body.fallLatitude);
      const longitude = Number(body.fallLongitude);
      const observerLatitude = numberOrNull(body.observerLatitude);
      const observerLongitude = numberOrNull(body.observerLongitude);
      const accuracy = numberOrNull(body.observerGpsAccuracyM);
      const radius = Number(body.planningRadiusKm);
      const allowedTypes = ["Possible meteorite fall","Bright fireball / meteor sighting","Possible recovered fragment","Radar / eyewitness report"];
      if (!allowedTypes.includes(body.eventType) || !eventTime || !String(body.eventTimeLocal || "").trim() ||
          !inRange(latitude,-90,90) || !inRange(longitude,-180,180) ||
          ![1,5,10,25].includes(radius) || !String(body.evidenceNotes || "").trim() ||
          String(body.evidenceNotes).length > 4000 ||
          ((observerLatitude === null) !== (observerLongitude === null)) ||
          (observerLatitude !== null && !inRange(observerLatitude,-90,90)) ||
          (observerLongitude !== null && !inRange(observerLongitude,-180,180)) ||
          (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0))) {
        return res.status(400).json({ error: "Check event type, time, coordinates, radius and evidence notes." });
      }
      const result = await withUserTransaction(user.id, async (db) => db.query(
        `insert into meteorite_recovery_reports
         (user_id,event_type,event_time,event_time_local,timezone_offset_minutes,
          estimated_fall_latitude,estimated_fall_longitude,planning_radius_km,
          observer_latitude,observer_longitude,observer_gps_accuracy_m,evidence_notes)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         returning id,event_type,event_time,event_time_local,timezone_offset_minutes,
          estimated_fall_latitude,estimated_fall_longitude,planning_radius_km,
          observer_latitude,observer_longitude,observer_gps_accuracy_m,evidence_notes,created_at`,
        [user.id,body.eventType,eventTime,String(body.eventTimeLocal),timezoneOffsetMinutes,latitude,longitude,radius,
          observerLatitude,observerLongitude,accuracy,String(body.evidenceNotes).trim()]
      ));
      return res.status(201).json({ report: result.rows[0], private: true });
    }

    if (body.action === "sighting") {
      const observedAt = iso(body.observedAt);
      const latitude = Number(body.latitude);
      const longitude = Number(body.longitude);
      const azimuth = Number(body.azimuth);
      const elevation = numberOrNull(body.elevation);
      const observerAltitudeM = numberOrNull(body.observerAltitudeM);
      const duration = numberOrNull(body.durationSeconds);
      const witness = String(body.witnessLabel || "Unidentified witness").trim();
      const notes = String(body.observationNotes || "").trim();
      if (!observedAt || !String(body.observedTimeLocal || "").trim() || !inRange(latitude,-90,90) ||
          !inRange(longitude,-180,180) || !inRange(azimuth,0,359.999999) ||
          (elevation !== null && !inRange(elevation,0,90)) ||
          (observerAltitudeM !== null && !inRange(observerAltitudeM,-500,9000)) ||
          (duration !== null && (!Number.isFinite(duration) || duration < 0)) ||
          !witness || witness.length > 120 || notes.length > 4000) {
        return res.status(400).json({ error: "Check witness, observation time, coordinates, azimuth and optional measurements." });
      }
      const result = await withUserTransaction(user.id, async (db) => db.query(
        `insert into fireball_witness_observations
         (user_id,witness_label,observed_at,observed_time_local,timezone_offset_minutes,
          observer_latitude,observer_longitude,observer_altitude_m,azimuth_true_north_deg,elevation_deg,duration_seconds,observation_notes)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         returning id,witness_label,observed_at,observed_time_local,timezone_offset_minutes,
          observer_latitude,observer_longitude,observer_altitude_m,azimuth_true_north_deg,elevation_deg,
          duration_seconds,observation_notes,created_at`,
        [user.id,witness,observedAt,String(body.observedTimeLocal),timezoneOffsetMinutes,latitude,longitude,observerAltitudeM,azimuth,elevation,duration,notes]
      ));
      return res.status(201).json({ sighting: result.rows[0], private: true });
    }

    return res.status(400).json({ error: "Unknown recovery action." });
  } catch (error) {
    console.error("Meteorite recovery API error:", error.message);
    return res.status(500).json({ error: "Unable to process private recovery records." });
  }
}

