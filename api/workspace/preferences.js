import { getAuthenticatedUser, withUserTransaction } from "../../lib/user-db.js";

export default async function handler(req, res) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Authentication required" });

    if (req.method === "GET") {
      const preferences = await withUserTransaction(user.id, async (db) => {
        const result = await db.query(
          "select display_name, preferred_timezone, preferred_units, created_at, updated_at from orbit_user_preferences where user_id = $1",
          [user.id]
        );
        return result.rows[0] || { display_name: user.name, preferred_timezone: "UTC", preferred_units: "metric" };
      });
      return res.status(200).json({ preferences });
    }

    if (req.method === "PUT") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const displayName = body.displayName == null ? user.name : String(body.displayName).trim().slice(0, 100);
      const timezone = String(body.timezone || "UTC").trim().slice(0, 80);
      const units = body.units === "imperial" ? "imperial" : "metric";
      const preferences = await withUserTransaction(user.id, async (db) => {
        const result = await db.query(
          `insert into orbit_user_preferences (user_id, display_name, preferred_timezone, preferred_units)
           values ($1, $2, $3, $4)
           on conflict (user_id)
           do update set display_name = excluded.display_name, preferred_timezone = excluded.preferred_timezone,
                         preferred_units = excluded.preferred_units, updated_at = now()
           returning display_name, preferred_timezone, preferred_units, created_at, updated_at`,
          [user.id, displayName || user.name, timezone || "UTC", units]
        );
        return result.rows[0];
      });
      return res.status(200).json({ preferences });
    }

    res.setHeader("Allow", "GET, PUT");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    console.error("Preferences API error:", error.message);
    return res.status(500).json({ error: "Unable to process preferences" });
  }
}
