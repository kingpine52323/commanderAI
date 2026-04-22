export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const { league, season } = req.query;
  if (!league) return res.status(400).json({ error: "league required" });
  try {
    const r = await fetch(
      `https://v3.football.api-sports.io/standings?league=${league}&season=${season || 2024}`,
      { headers: { "x-apisports-key": process.env.API_FOOTBALL_KEY } }
    );
    const data = await r.json();
    res.status(200).json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}
