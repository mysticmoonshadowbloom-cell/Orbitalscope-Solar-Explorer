import { getAuthenticatedUser, withUserTransaction } from "../../lib/user-db.js";

export default async function handler(req, res) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Authentication required" });

    if (req.method === "GET") {
      const rows = await withUserTransaction(user.id, async (db) => {
        const result = await db.query(
          "select id, object_type, object_designation, label, notes, created_at, updated_at from orbit_saved_objects where owner_id = $1 order by created_at desc limit 200",
          [user.id]
        );
        return result.rows;
      });
      return res.status(200).json({ items: rows });
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const type = String(body.objectType || "").trim().slice(0, 60);
      const designation = String(body.designation || "").trim().slice(0, 120);
      const label = body.label == null ? null : String(body.label).trim().slice(0, 120);
      const notes = body.notes == null ? null : String(body.notes).trim().slice(0, 2000);
      if (!type || !designation) return res.status(400).json({ error: "objectType and designation are required" });
      const row = await withUserTransaction(user.id, async (db) => {
        const result = await db.query(
          `insert into orbit_saved_objects (owner_id, object_type, object_designation, label, notes)
           values ($1, $2, $3, $4, $5)
           on conflict (owner_id, object_type, object_designation)
           do update set label = excluded.label, notes = excluded.notes, updated_at = now()
           returning id, object_type, object_designation, label, notes, created_at, updated_at`,
          [user.id, type, designation, label, notes]
        );
        return result.rows[0];
      });
      return res.status(201).json({ item: row });
    }

    if (req.method === "DELETE") {
      const id = String(req.query?.id || "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: "A valid saved-object id is required" });
      const deleted = await withUserTransaction(user.id, async (db) => {
        const result = await db.query("delete from orbit_saved_objects where id = $1::uuid and owner_id = $2 returning id", [id, user.id]);
        return result.rowCount > 0;
      });
      return res.status(deleted ? 200 : 404).json({ deleted });
    }

    res.setHeader("Allow", "GET, POST, DELETE");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    console.error("Saved object API error:", error.message);
    return res.status(500).json({ error: "Unable to process saved objects" });
  }
}
