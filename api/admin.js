import { getServiceClient } from "./_lib/supabaseAdmin.js";
import { adminTokenProblem, bearer } from "./_lib/adminToken.js";
import { adminCredentials } from "./_lib/adminSecret.js";
import { sendBrevo, senderAddress } from "./_lib/brevo.js";
import { adminThread, adminReply, adminInboundSetup } from "./_lib/threads.js";
import { withArt } from "./_lib/emailArt.js";
import { InputError } from "./_lib/errors.js";
import { signUpload, removeFiles, adminEmail } from "./_lib/adminOps.js";
import { queryStampingPaid } from "./_lib/paidAt.js";
import { adminReminderNow } from "./_lib/reminders.js";
import { couponStatus, couponSend } from "./_lib/unfinishedCoupon.js";
import { cartsForAdmin, cartCouponSend } from "./_lib/cartCoupon.js";
import { couponGift, isOldGift, oldGift, unsubscribedLeads } from "./_lib/leadsCoupon.js";
import { cardCheck } from "./_lib/stripe.js";
import { newArtPreview, newArtSend, newArtStatus, newArtTest } from "./_lib/newArtEmail.js";
import { siteUrl } from "./_lib/site.js";
import { personFind, personErase } from "./_lib/erasePerson.js";
import { opClientPassword } from "./_lib/collectorPassword.js";
import { adminCovers, adminCoverSet } from "./_lib/collectionCovers.js";
import { adminPins, adminPinsSet } from "./_lib/collectionPins.js";
import { adminSeasons, adminSeasonsSet } from "./_lib/seasons.js";
import { adminPayWays, adminPayWaysSet, adminPayPalSet } from "./_lib/payOn.js";
import { adminLookVotes, adminLookVoteDraw } from "./_lib/lookVote.js";
import { adminLookVoteResult, adminLookVoteResultSend } from "./_lib/lookVoteResult.js";
import { shipStatus, shipRates, shipBuy, shipLabelLink, shipLabelPrint, shipsFromRead, shipsFromSet, shipCosts, shipCostSet, shipCr, shipCrSet } from "./_lib/shipping.js";
import { shippo } from "./_lib/shippo.js";
import { trackSweep } from "./_lib/shipTrack.js";
import { adminTelegram, adminTelegramConnect, adminTelegramRemove, adminIntakeList, adminIntakePicture, adminIntakeRead, adminIntakeDrop } from "./_lib/telegram.js";
import { aiStatus, aiRead } from "./_lib/aiReader.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: { message: "Method not allowed" } });
  const db = getServiceClient();
  if (!db) {
    console.error("admin: SUPABASE_SERVICE_ROLE_KEY or SUPABASE_URL not configured");
    return res.status(503).json({ error: { message: "Database not configured" } });
  }
  let creds;
  try {
    creds = await adminCredentials(db);
  } catch (e) {
    console.error("admin:", e?.message || e);
    return res.status(503).json({ error: { message: "Admin login unavailable, try again in a minute" } });
  }
  // Refused: ONE line in the server log saying exactly why (never the token or a secret), so a refusal
  // is never again a guess between "the sign-in ran out" and "the server changed its secret".
  const why = creds ? adminTokenProblem(bearer(req), creds.secret) : "no admin password is set up on the server";
  if (why) {
    console.warn(`admin: refused (401): ${why}${creds ? ` · secret: ${creds.source}` : ""} · ${String(req.body?.kind || "no kind").replace(/[^\w-]/g, "").slice(0, 40)}`);
    return res.status(401).json({ error: { message: "Admin login required" } });
  }
  const body = req.body || {};
  const send = async (m) => sendBrevo({ ...m, htmlContent: await withArt(db, m.htmlContent) });
  try {
    // The admin's query as before; an Orders write that turns an order paid also marks its
    // artwork SOLD (Andy, 2026-11-17: "when an item is sold / paid for it should be marked as SOLD"),
    // and keeps the day it was paid, once (paidAt.js; Andy, 2026-12-03: "the day the money came in !").
    if (body.kind === "query") return res.status(200).json(await queryStampingPaid(db, body.table, body.chain));
    if (body.kind === "storage-sign") return res.status(200).json(await signUpload(db, body.path));
    if (body.kind === "storage-remove") return res.status(200).json(await removeFiles(db, body.paths));
    if (body.kind === "email") return res.status(200).json(isOldGift(body) ? await oldGift(db, body, { send }) : await adminEmail({ send }, body));
    if (body.kind === "request-thread") return res.status(200).json(await adminThread(db, body));
    if (body.kind === "request-reply") return res.status(200).json(await adminReply(db, body, { sender: senderAddress(), send }));
    if (body.kind === "inbound-setup") return res.status(200).json(await adminInboundSetup());
    if (body.kind === "reminder-now") return res.status(200).json(await adminReminderNow(db, { send }));
    // "Didn't finish paying" -> "Send a coupon": only on Andy's tap, one buyer, one email.
    if (body.kind === "coupon-status") return res.status(200).json(await couponStatus(db, body));
    if (body.kind === "coupon-send") return res.status(200).json(await couponSend(db, body, { send }));
    // "Left in the cart" -> "Send a coupon": the same, for someone who left art in their cart.
    if (body.kind === "carts-left") return res.status(200).json(await cartsForAdmin(db));
    if (body.kind === "cart-coupon-send") return res.status(200).json(await cartCouponSend(db, body, { send }));
    // Leads: the email of "+ Create Coupon", and which of these people asked for no more coupons.
    if (body.kind === "coupon-gift") return res.status(200).json(await couponGift(db, body, { send }));
    if (body.kind === "unsubscribed") return res.status(200).json(await unsubscribedLeads(db, body));
    // Artworks -> "Tell collectors": which pieces went, the email itself to look at with the groups Aliana
    // picks from and their counts, a test copy to the shop's own inbox, and Send, only on her press and
    // once per piece (newArtEmail.js). Saving a piece never sends it.
    if (body.kind === "newart-status") return res.status(200).json(await newArtStatus(db));
    if (body.kind === "newart-preview") return res.status(200).json(await newArtPreview(db, body));
    if (body.kind === "newart-test") return res.status(200).json(await newArtTest(db, body, { send }));
    if (body.kind === "newart-send") return res.status(200).json(await newArtSend(db, body, { send }));
    // deep: "Check again" makes a real $0.50 payment page on Stripe's own site, cards only (not
    // the card form inside fonkiart.com), and cancels it at once (see cardCheck).
    if (body.kind === "card-check") return res.status(200).json(await cardCheck({ deep: body.deep === true, site: siteUrl() }));
    // Admin -> Privacy: everything the shop keeps for one email, then erase it (erasePerson.js).
    if (body.kind === "person-find") return res.status(200).json(await personFind(db, body));
    if (body.kind === "person-erase") return res.status(200).json(await personErase(db, body));
    // Admin -> Clients: a Collectors Room password, scrambled here before it is saved; the answer is { ok } only.
    if (body.kind === "client-password") return res.status(200).json(await opClientPassword(db, body));
    // Settings -> Collection Covers: every collection's chosen cover, and one collection's cover chosen or
    // put back to automatic (collectionCovers.js: only a photo of that collection's own pieces).
    if (body.kind === "covers") return res.status(200).json(await adminCovers(db));
    if (body.kind === "cover-set") return res.status(200).json(await adminCoverSet(db, body));
    // Settings -> Categories -> The Shop's Order: the collections pinned to the top of the shop, and the whole list
    // saved in her order (collectionPins.js).
    if (body.kind === "pins") return res.status(200).json(await adminPins(db));
    if (body.kind === "pins-set") return res.status(200).json(await adminPinsSet(db, body));
    // Settings -> Seasons: the master switch and each season's, read, and one of them saved (seasons.js).
    if (body.kind === "seasons") return res.status(200).json(await adminSeasons(db));
    if (body.kind === "seasons-set") return res.status(200).json(await adminSeasonsSet(db, body));
    // Settings -> Zelle, Venmo, Cash App, PayPal: the "Offer at checkout" switches, read, and one of them saved; and
    // the shop's PayPal, saved (payOn.js).
    if (body.kind === "pay-ways") return res.status(200).json(await adminPayWays(db));
    if (body.kind === "pay-ways-set") return res.status(200).json(await adminPayWaysSet(db, body));
    if (body.kind === "pay-paypal-set") return res.status(200).json(await adminPayPalSet(db, body));
    // The vote for the shop's look and its Giveaway (lookVote.js): the count, and the draw after the close.
    if (body.kind === "look-votes") return res.status(200).json(await adminLookVotes(db));
    if (body.kind === "look-vote-draw") return res.status(200).json(await adminLookVoteDraw(db));
    // Then its result, once, on Aliana's press (lookVoteResult.js): who it would go to, and Send.
    if (body.kind === "look-vote-result") return res.status(200).json(await adminLookVoteResult(db));
    if (body.kind === "look-vote-result-send") return res.status(200).json(await adminLookVoteResultSend(db, body, { send }));
    // Orders -> "Ship this piece" (shipping.js): USPS, UPS and FedEx labels through Shippo, the prices first, only
    // for a paid order and once per order; Settings -> Ships from: the shop's own address for them.
    if (body.kind === "ship-status") return res.status(200).json(await shipStatus(db, body, { shippo }));
    if (body.kind === "ship-rates") return res.status(200).json(await shipRates(db, body, { shippo }));
    if (body.kind === "ship-buy") return res.status(200).json(await shipBuy(db, body, { shippo }));
    // "Print label": a short-lived link to the shop's own copy of the label (Shippo's link only when there is none).
    if (body.kind === "ship-label-link") return res.status(200).json(await shipLabelLink(db, body));
    if (body.kind === "ship-label-print") return res.status(200).json(await shipLabelPrint(db, body, { shippo }));
    // Admin -> Orders, on opening: the carrier scans of the labels bought here (shipTrack.js), at most every 10 minutes.
    if (body.kind === "ship-track") return res.status(200).json(await trackSweep(db, { shippo, mail: { send } }));
    if (body.kind === "ships-from") return res.status(200).json(await shipsFromRead(db));
    if (body.kind === "ships-from-set") return res.status(200).json(await shipsFromSet(db, body));
    // Orders -> what each shipment really cost, and "Shipping so far" (shipping.js): read for the whole list at once, and
    // the cost of a piece sent another way, typed. Admin only: never on a buyer's page, email or feed.
    if (body.kind === "ship-costs") return res.status(200).json(await shipCosts(db, body, { shippo }));
    if (body.kind === "ship-cost-set") return res.status(200).json(await shipCostSet(db, body));
    // Orders -> "From Costa Rica" (shipping.js): what each order would cost to send from Costa Rica, FedEx's estimate and
    // the real quote typed, read for the whole list at once. Admin only, the same.
    if (body.kind === "ship-cr") return res.status(200).json(await shipCr(db, body));
    if (body.kind === "ship-cr-set") return res.status(200).json(await shipCrSet(db, body));
    // Settings -> Telegram (telegram.js): where the shop's bot stands, Connect (its webhook and a 6-digit code to pair
    // a chat), and Remove a paired chat. Orders and Clients -> "From Telegram": the drafts the bot took, a picture's
    // private link for Admin's own reader, what was read from it, and the draft deleted on Save or Discard. Admin only.
    if (body.kind === "telegram") return res.status(200).json(await adminTelegram(db, body));
    if (body.kind === "telegram-connect") return res.status(200).json(await adminTelegramConnect(db, body));
    if (body.kind === "telegram-remove") return res.status(200).json(await adminTelegramRemove(db, body));
    if (body.kind === "intake-list") return res.status(200).json(await adminIntakeList(db));
    if (body.kind === "intake-picture") return res.status(200).json(await adminIntakePicture(db, body));
    if (body.kind === "intake-read") return res.status(200).json(await adminIntakeRead(db, body));
    if (body.kind === "intake-drop") return res.status(200).json(await adminIntakeDrop(db, body));
    // Orders and Clients -> "From a picture": a handwritten note this device's reader can't read goes once to Claude,
    // Anthropic's AI, on DEMAS's key (aiReader.js; never stored, never logged). Settings shows only whether it is on.
    if (body.kind === "ai-status") return res.status(200).json(aiStatus());
    if (body.kind === "ai-read") return res.status(200).json(await aiRead(body));
    return res.status(400).json({ error: { message: "Unknown request" } });
  } catch (e) {
    if (e instanceof InputError) return res.status(e.status).json({ error: { message: e.message } });
    console.error("admin:", e?.message || e);
    return res.status(500).json({ error: { message: e?.message || "Server error" } });
  }
}
