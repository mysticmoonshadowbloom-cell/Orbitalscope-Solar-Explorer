const QUERY = "select top 10 pl_name,hostname,discoverymethod,disc_year,pl_rade,pl_bmasse,pl_orbper from ps order by disc_year desc";

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  try {
    const url = new URL("https://exoplanetarchive.ipac.caltech.edu/TAP/sync");
    url.searchParams.set("query", QUERY);
    url.searchParams.set("format", "json");
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) throw new Error(`NASA Exoplanet Archive returned HTTP ${response.status}`);
    const rows = await response.json();
    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json({
      source: "https://exoplanetarchive.ipac.caltech.edu/",
      fetchedAt: new Date().toISOString(),
      items: Array.isArray(rows) ? rows : []
    });
  } catch (error) {
    console.error("OrbitScope Exoplanet Archive proxy failed:", error.message);
    return res.status(502).json({ error: "NASA Exoplanet Archive is temporarily unavailable." });
  }
}
