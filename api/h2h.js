export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const { h2h } = req.query;
  if (!h2h) return res.status(400).json({ error: "h2h required" });
  try {
    const r = await fetch(
      `https://v3.football.api-sports.io/fixtures/headtohead?h2h=${h2h}&last=10`,
      { headers: { "x-apisports-key": process.env.API_FOOTBALL_KEY } }
    );
    const data = await r.json();
    res.status(200).json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}
