import { createClient } from "@supabase/supabase-js";
import { feedCsv } from "../src/lib/metaFeed.js";

// The shop's catalog for Instagram and Facebook: https://fonkiart.com/feeds/meta-catalog.csv (vercel.json sends
// that address here; /api/catalog-feed answers the same). Which pieces and which fields: src/lib/metaFeed.js.
// Read with the shop's PUBLIC key, so it can only ever see what the shop itself shows every visitor.
// Read-only, and nothing about the reader is kept. A read that fails says so in plain words, never the
// database's own message.
const SUPABASE_URL      = process.env.VITE_SUPABASE_URL      || process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

// Meta reads the feed on a schedule (hourly at most): an hour at the edge, and the last good copy for a day while
// a fresh one is made.
export const CACHE = "public, s-maxage=3600, stale-while-revalidate=86400";

const publicDb = () => (SUPABASE_URL && SUPABASE_ANON_KEY ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null);

// openDb: the database to read from (a stand-in in the tests).
export function feedHandler(openDb = publicDb) {
  return async function handler(req, res) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD");
      return res.status(405).send("Method not allowed");
    }
    const db = openDb();
    if (!db) {
      console.error("catalog-feed: the shop's database is not configured");
      return res.status(503).send("The catalog is not available just now.");
    }
    const { data, error } = await db.from("Artworks").select("*").order("created_at", { ascending: false });
    if (error) {
      console.error("catalog-feed:", error?.message || error);
      return res.status(503).send("The catalog is not available just now.");
    }
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Cache-Control", CACHE);
    return res.status(200).send(feedCsv(data));
  };
}

export default feedHandler();
