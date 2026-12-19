const SOURCE = "https://science.nasa.gov/wp-json/wp/v2/apod-basic?per_page=5";

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  try {
    const response = await fetch(SOURCE, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`NASA APOD returned HTTP ${response.status}`);
    const payload = await response.json();
    const rows = Array.isArray(payload) ? payload : payload?.items || [];
    const items = rows.map((item) => {
      const meta = item?.meta || item?.acf || item || {};
      const title = meta.title || item?.title?.rendered || item?.title || "NASA Astronomy Picture of the Day";
      return {
        date: meta.date || item?.date?.slice?.(0, 10) || "",
        title: typeof title === "string" ? title : title?.rendered || "NASA Astronomy Picture of the Day",
        explanation: meta.explanation || meta.description || item?.excerpt?.rendered || "",
        mediaType: meta.media_type || meta.mediaType || "image",
        imageUrl: meta.hdurl || meta.url || meta.image_url || item?.featured_image || null,
        pageUrl: meta.permalink || meta.url || item?.link || "https://science.nasa.gov/apod/",
        credit: meta.copyright || meta.credit || item?.copyright || ""
      };
    });
    res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400");
    return res.status(200).json({ source: SOURCE, fetchedAt: new Date().toISOString(), items });
  } catch (error) {
    console.error("OrbitScope NASA APOD proxy failed:", error.message);
    return res.status(502).json({ error: "NASA APOD feed is temporarily unavailable." });
  }
}
