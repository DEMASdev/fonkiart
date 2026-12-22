// Carrier scans move an order on by themselves. Andy, 2026-12-21: "Once the label is printed and then taken to ups
// ... Shouldn't it be automatic the ... Shipped status once read by the carrier?", then "303A": for a label bought here
// (Shippo), the carrier's first scan (Shippo's TRANSIT) makes a Paid order Shipped and sends the collector the same
// "shipped" email Admin sends (src/lib/adminEmails.js statusEmailFor), and the delivery scan (DELIVERED) makes it
// Delivered, with Admin's "delivered" email.
//  - Each email goes once: the status moves only from what it was, in ONE database step, and only the step that moved
//    it sends. An order Admin already moved is left as it is.
//  - What reaches the shop is never believed: Shippo's webhook only says WHICH label to look at, and its status is read
//    again from Shippo with the shop's key (shippo.js track). The webhook's caller is told nothing back.
//  - Only labels bought here are followed: Shippo follows those for free, and charges to follow a number typed by hand
//    (those stay Admin's, as before).
// Three ways in: Shippo's track_updated webhook (POST /api/ship-track: within minutes of the scan), the look three times a day (GET
// /api/ship-track, vercel.json crons) and Admin opening Orders (admin kind ship-track). The last two look at most once
// every SWEEP_GAP_MS.
import crypto from "crypto";
import { listNotes, readNote, writeNote } from "./systemNote.js";
import { adminEmail } from "./adminOps.js";
import { lowerEmail, onlyTheirs, withEmail } from "./sameEmail.js";
import { statusEmailFor } from "../../src/lib/adminEmails.js";
import { TRACKING_NUMBER_RE } from "../../src/lib/tracking.js";

export const TRACK_NOTE = "ship-track.json";
// The labels bought here: shipping.js's notes (its LABELS_DIR), named here so the shop's public door (api/store.js)
// doesn't carry the whole shipping code (tests/shipTrack.test.js holds the two names the same).
export const LABELS_DIR = "ship-labels";
export const SWEEP_GAP_MS = 10 * 60 * 1000;
const LOOK_GAP_MS = 2 * 60 * 1000; // one label's webhook, looked at again at most this often
const FORGET_MS = 24 * 60 * 60 * 1000;
const MOST = 40; // labels looked at in one go
const FOLLOWED = new Set(["usps", "ups", "fedex"]); // the carriers labels are bought for here, Shippo's own names
const WAITING = ["paid", "shipped"];
// Shippo's status -> the order's next status, and the statuses it may move from.
const MOVES = { TRANSIT: ["shipped", ["paid"]], DELIVERED: ["delivered", ["paid", "shipped"]] };
const COLUMNS = "id,status,item_title,client_email,tracking_carrier,tracking_number,tracking_url";

// Vercel's CRON_SECRET, compared in constant time.
const sha = (v) => crypto.createHash("sha256").update(String(v ?? "")).digest();
export const sameSecret = (given, actual) => crypto.timingSafeEqual(sha(given), sha(actual));

const followable = (o) => FOLLOWED.has(o?.tracking_carrier) && typeof o.tracking_number === "string" && TRACKING_NUMBER_RE.test(o.tracking_number);

// The orders whose label was bought here (ship-labels/<id>.json, state "bought") and that still carry that label's own
// tracking number: one typed over it by hand isn't Shippo's to follow for free.
async function boughtHere(db, orders) {
  const notes = await Promise.all(orders.map((o) => readNote(db, `${LABELS_DIR}/${o.id}.json`)));
  return orders.filter((o, i) => notes[i]?.state === "bought" && notes[i].carrier === o.tracking_carrier && String(notes[i].trackingNumber ?? "").trim() === o.tracking_number.trim());
}

// The collector's first name, as Admin's own status email greets them (Clients), else "there".
async function firstName(db, email) {
  try {
    const { data, error } = await withEmail(db.from("Clients").select("name,email"), "email", email).limit(5);
    if (error) throw error;
    const name = onlyTheirs(data, "email", email).map((r) => String(r.name ?? "").trim()).find(Boolean);
    return name ? name.split(/\s+/)[0] : "there";
  } catch { return "there"; }
}

// One order: moved on if Shippo's status says so and it still stands where that move starts. Answers what was done.
async function moveOrder(db, order, said, mail) {
  const move = MOVES[said];
  if (!move || !move[1].includes(order.status)) return null;
  const [next, from] = move;
  const { data, error } = await db.from("Orders").update({ status: next }).eq("id", order.id).in("status", from).select("id");
  if (error) throw error;
  if (!data?.length) return null; // moved meanwhile (Admin, or another scan): its email went with that move
  let emailed = false;
  const email = lowerEmail(order.client_email);
  if (email && mail?.send) {
    try {
      const m = statusEmailFor({ status: next, order: { ...order, status: next }, name: await firstName(db, email) });
      if (m) {
        await adminEmail({ send: mail.send }, { to: String(order.client_email).trim(), subject: m.subject, heading: m.heading, content: m.content, pieces: [order.item_title] });
        emailed = true;
      }
    } catch (e) { console.error(`ship-track: order ${order.id} is ${next} now, but its email couldn't be sent:`, e?.message || e); }
  }
  console.info(`ship-track: order ${order.id}: ${order.status} -> ${next} at the carrier's scan${emailed ? ", emailed" : ""}`);
  return { id: order.id, status: next, emailed };
}

async function lookAt(db, orders, { shippo, mail }) {
  const moved = [];
  for (const o of orders) {
    let said;
    try { said = (await shippo.track(o.tracking_carrier, o.tracking_number))?.tracking_status?.status; } catch (e) {
      console.warn(`ship-track: order ${o.id}: Shippo's tracking wasn't read:`, e?.message || e);
      continue;
    }
    const m = await moveOrder(db, o, typeof said === "string" ? said : "", mail);
    if (m) moved.push(m);
  }
  return moved;
}

// Every label bought here whose order is still Paid or Shipped, looked at once (the three daily looks, and Admin -> Orders).
// Answers { looked, moved: [{ id, status, emailed }] }, or why nothing was looked at.
export async function trackSweep(db, { shippo, mail, now = Date.now() } = {}) {
  if (!shippo?.connected?.()) return { looked: 0, moved: [], reason: "not connected" };
  const note = await readNote(db, TRACK_NOTE);
  if (note.sweptAt && now - Date.parse(note.sweptAt) < SWEEP_GAP_MS) return { looked: 0, moved: [], reason: "looked lately" };
  // Written first, so a second call right after looks at nothing.
  await writeNote(db, TRACK_NOTE, { ...note, sweptAt: new Date(now).toISOString() }, "carrier scans");
  const ids = (await listNotes(db, LABELS_DIR)).map((n) => /^(\d+)\.json$/.exec(n)?.[1]).filter(Boolean);
  const orders = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db.from("Orders").select(COLUMNS).in("id", ids.slice(i, i + 100)).in("status", WAITING);
    if (error) throw error;
    orders.push(...(data || []).filter(followable));
  }
  orders.sort((a, b) => Number(b.id) - Number(a.id));
  const look = await boughtHere(db, orders.slice(0, MOST));
  return { looked: look.length, moved: await lookAt(db, look, { shippo, mail }) };
}

// Shippo's track_updated webhook (https://fonkiart.com/api/ship-track): the label it names, looked at again
// from Shippo. Always answers { ok: true } and nothing more: the caller learns nothing about any order.
export async function opShippoTrack(db, body = {}, mail, { shippo, now = Date.now() } = {}) {
  const d = body && typeof body === "object" ? body.data : null;
  const carrier = typeof d?.carrier === "string" ? d.carrier.trim().toLowerCase() : "";
  const number = typeof d?.tracking_number === "string" ? d.tracking_number.trim() : "";
  if (body?.event !== "track_updated" || !FOLLOWED.has(carrier) || !TRACKING_NUMBER_RE.test(number) || !shippo?.connected?.()) return { ok: true };
  const { data, error } = await db.from("Orders").select(COLUMNS).eq("tracking_carrier", carrier).eq("tracking_number", number).in("status", WAITING).limit(10);
  if (error) throw error;
  if (!data?.length) return { ok: true };
  const note = await readNote(db, TRACK_NOTE);
  const looked = Object.fromEntries(Object.entries(note.looked && typeof note.looked === "object" ? note.looked : {}).filter(([, at]) => now - Date.parse(at) < FORGET_MS));
  const key = `${carrier}:${number}`;
  if (looked[key] && now - Date.parse(looked[key]) < LOOK_GAP_MS) return { ok: true };
  await writeNote(db, TRACK_NOTE, { ...note, looked: { ...looked, [key]: new Date(now).toISOString() } }, "carrier scans");
  await lookAt(db, await boughtHere(db, data.filter(followable)), { shippo, mail });
  return { ok: true };
}
