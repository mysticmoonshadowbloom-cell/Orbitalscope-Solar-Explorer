import { Pool } from "pg";

let pool;
function getPool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured");
  if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2, idleTimeoutMillis: 5000, connectionTimeoutMillis: 5000, ssl: { rejectUnauthorized: true } });
  return pool;
}

export default async function handler(_req, res) {
  try {
    await getPool().query("select 1");
    res.status(200).json({ status: "ok", service: "orbitscope-api", database: "connected" });
  } catch (error) {
    console.error("OrbitScope health check failed:", error.message);
    res.status(503).json({ status: "degraded", service: "orbitscope-api", database: "unavailable" });
  }
}
