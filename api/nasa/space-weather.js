export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const end = new Date();
  const start = new Date(end.getTime() - 7 * 86400000);
  const date = (value) => value.toISOString().slice(0, 10);
  const apiKey = process.env.NASA_API_KEY || "DEMO_KEY";
  try {
    const url = new URL("https://api.nasa.gov/DONKI/notifications");
    url.searchParams.set("startDate", date(start));
    url.searchParams.set("endDate", date(end));
    url.searchParams.set("type", "all");
    url.searchParams.set("api_key", apiKey);
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) throw new Error(`NASA DONKI returned HTTP ${response.status}`);
    const payload = await response.json();
    const items = (Array.isArray(payload) ? payload : []).slice(0, 30).map((item) => ({
      id: item.messageID || item.messageId || "",
      type: item.messageType || item.message_type || "Space weather",
      time: item.messageIssueTime || item.message_issue_time || "",
      body: item.messageBody || item.message_body || "",
      link: item.messageURL || item.message_url || "https://ccmc.gsfc.nasa.gov/tools/DONKI/"
    }));
    res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=3600");
    return res.status(200).json({
      source: "https://ccmc.gsfc.nasa.gov/tools/DONKI/",
      fetchedAt: new Date().toISOString(),
      items
    });
  } catch (error) {
    console.error("OrbitScope NASA DONKI proxy failed:", error.message);
    return res.status(502).json({ error: "NASA space-weather feed is temporarily unavailable." });
  }
}
