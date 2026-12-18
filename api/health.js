import { Pool } from "pg";

let pool;
function getPool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured");
  if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2, idleTimeoutMillis: 5000, connectionTimeoutMillis: 5000, ssl: { rejectUnauthorized: true } });
  return pool;
}

export default async function handler(_req, res) {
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
