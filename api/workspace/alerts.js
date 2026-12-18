import { getAuthenticatedUser, withUserTransaction } from "../../lib/user-db.js";

export default async function handler(req, res) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Authentication required" });

    if (req.method === "GET") {
      const alerts = await withUserTransaction(user.id, async (db) => {
        const result = await db.query(
          "select id, event_type, event_key, lead_minutes, enabled, created_at from orbit_event_alerts where owner_id = $1 order by created_at desc limit 200",
          [user.id]
        );
        return result.rows;
      });
      return res.status(200).json({ alerts });
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const eventType = String(body.eventType || "").trim().slice(0, 60);
      const eventKey = String(body.eventKey || "").trim().slice(0, 160);
      const leadMinutes = Number(body.leadMinutes ?? 60);
      const enabled = body.enabled !== false;
      if (!eventType || !eventKey || !Number.isInteger(leadMinutes) || leadMinutes < 0 || leadMinutes > 43200) {
        return res.status(400).json({ error: "Valid eventType, eventKey and leadMinutes (0–43200) are required" });
      }
      const alert = await withUserTransaction(user.id, async (db) => {
        const result = await db.query(
          `insert into orbit_event_alerts (owner_id, event_type, event_key, lead_minutes, enabled)
           values ($1, $2, $3, $4, $5)
           on conflict (owner_id, event_type, event_key)
           do update set lead_minutes = excluded.lead_minutes, enabled = excluded.enabled
           returning id, event_type, event_key, lead_minutes, enabled, created_at`,
          [user.id, eventType, eventKey, leadMinutes, enabled]
        );
        return result.rows[0];
      });
      return res.status(201).json({ alert });
    }

    if (req.method === "DELETE") {
      const id = String(req.query?.id || "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: "A valid alert id is required" });
      const deleted = await withUserTransaction(user.id, async (db) => {
        const result = await db.query("delete from orbit_event_alerts where id = $1::uuid and owner_id = $2 returning id", [id, user.id]);
        return result.rowCount > 0;
      });
      return res.status(deleted ? 200 : 404).json({ deleted });
    }

    res.setHeader("Allow", "GET, POST, DELETE");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    console.error("Event alert API error:", error.message);
    return res.status(500).json({ error: "Unable to process event alerts" });
  }
}
