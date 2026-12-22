// Shippo's door: carrier scans move an order on by themselves (api/_lib/shipTrack.js; Andy, 2026-12-21, "303A").
// Its own file, so the buyer's door (api/store.js) never carries shipping (tests/shipping.test.js, "only Admin reaches
// shipping"). Function budget: the 9th file in api/ (Hobby cap is 12).
//   POST /api/ship-track  -> Shippo's track_updated webhook (Shippo -> Settings -> API -> Webhooks). It only names a
//                            label; its status is read again from Shippo with the shop's key. Always { ok: true }.
//   GET  /api/ship-track  -> the look three times a day (vercel.json crons: 14:00, 19:00, 00:00 UTC), with Vercel's CRON_SECRET when it is set.
import { getServiceClient } from "./_lib/supabaseAdmin.js";
import { sendBrevo } from "./_lib/brevo.js";
import { withArt } from "./_lib/emailArt.js";
import { bearer } from "./_lib/adminToken.js";
import { opShippoTrack, sameSecret, trackSweep } from "./_lib/shipTrack.js";
import { shippo } from "./_lib/shippo.js";

export default async function handler(req, res) {
  if (req.method !== "POST" && req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const secret = process.env.CRON_SECRET;
  if (req.method === "GET" && secret && !sameSecret(bearer(req), secret)) return res.status(401).json({ error: "Not allowed" });
  const db = getServiceClient();
  if (!db) {
    console.error("ship-track: SUPABASE_SERVICE_ROLE_KEY or SUPABASE_URL not configured");
    return res.status(503).json({ error: "Not configured" });
  }
  const mail = { send: async (m) => sendBrevo({ ...m, htmlContent: await withArt(db, m.htmlContent) }) };
  try {
    if (req.method === "POST") return res.status(200).json(await opShippoTrack(db, req.body || {}, mail, { shippo }));
    const { looked, moved, reason } = await trackSweep(db, { shippo, mail });
    return res.status(200).json({ ok: true, looked, moved: moved.length, ...(reason && { reason }) });
  } catch (e) {
    console.error(`ship-track ${req.method}:`, e?.message || e);
    return res.status(req.method === "POST" ? 200 : 500).json(req.method === "POST" ? { ok: true } : { error: "Something went wrong" });
  }
}
