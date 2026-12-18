export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const query = String(req.query?.q || "nebula").trim().slice(0, 80);
  if (!query) return res.status(400).json({ error: "A search query is required." });
  try {
    const url = new URL("https://images-api.nasa.gov/search");
    url.searchParams.set("q", query);
    url.searchParams.set("media_type", "image");
    url.searchParams.set("page_size", "8");
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) throw new Error(`NASA Image Library returned HTTP ${response.status}`);
    const payload = await response.json();
    const items = (payload?.collection?.items || []).map((item) => {
      const data = item?.data?.[0] || {};
      const links = item?.links || [];
      return {
        nasaId: data.nasa_id || "",
        title: data.title || "NASA image",
        description: data.description || "",
        dateCreated: data.date_created || "",
        center: data.center || "",
        photographer: data.photographer || "",
        imageUrl: links.find((link) => link.rel === "preview")?.href || links[0]?.href || null,
        pageUrl: data.nasa_id ? `https://images.nasa.gov/details/${encodeURIComponent(data.nasa_id)}` : "https://images.nasa.gov/"
      };
    });
    res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400");
    return res.status(200).json({ query, source: "https://images.nasa.gov/", fetchedAt: new Date().toISOString(), items });
  } catch (error) {
    console.error("OrbitScope NASA Image Library proxy failed:", error.message);
    return res.status(502).json({ error: "NASA Image Library is temporarily unavailable." });
  }
}
