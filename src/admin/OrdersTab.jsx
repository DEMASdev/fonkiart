import { useState, useEffect, useRef, Fragment } from "react";
import { adminDb as supabase, adminAction } from "../lib/adminDb";
import { wantsOpenList, doneOpenList } from "../lib/adminLink";
import { sendEmail } from "../utils/helpers";
import { invoiceEmail, statusEmailFor } from "../lib/adminEmails";
import { invoiceLink, findArtwork } from "../lib/invoiceView";
import { invoiceNumber } from "../lib/invoiceNumber";
import CopyButton from "../components/CopyButton";
import ArtThumb from "./ArtThumb";
import CouponAsk from "./CouponAsk";
import CartsLeft from "./CartsLeft";
import ShipAddressDialog from "./ShipAddressDialog";
import ShipPanel from "./ShipPanel";
import OrderDialog from "./OrderDialog";
import StatePicker from "./StatePicker";
import AddressBox, { ZipNote, zipKeys, zipNote, ZIP_HELD } from "../components/AddressBox";
import PasteToFill from "./PasteToFill";
import PictureIntake from "./PictureIntake";
import TelegramDrafts from "./TelegramDrafts";
import "./adminTight.css";
import { ShippingSoFar, ShipCostLine, ShipCostForm, CrLine, CrPanel } from "./ShipCost";
import { shipsCounted, costAmount, CR_COMPARE } from "../lib/shipCost";
import { ORDER_STATUSES, isPaid, canMarkPaid, markPaidChoices, asksPaidMethod, statusChange, resendQuestion, paidPick, statusOptions, paidWords } from "../lib/orderStatus";
import { CARRIERS, NO_TRACKING, PICKUP_FIELDS, PICKUP_LABEL, isPickup, orderTracking, orderTrackingLink, hasTrackingSaved, carrierLabel, trackingFields, trackingSave, withNumber } from "../lib/tracking";
import { hasShipAddress, shipLines, orderShipTo, US_COUNTRY } from "../lib/shipAddress";
import { needsAddress, nextStep, shipShort, shipPrefill, orderRef, approvalNote, unfinishedCard, unfinishedThisWeek } from "../lib/orderRow";
import { sellPrice } from "../lib/salePrice";
import { hasPayPal } from "../lib/payWays";
// The id in `ask` while the "+ Add Order" form asks "Paid by:" (an order's own id otherwise).
const NEW_ORDER = "new-order";
// "Done" words in plum-grey, never green (Andy, 2026-11-22: "no green on the sile maybe soft lilac
// or violet but no green").
const DONE_TEXT = { margin:0, fontSize:16, lineHeight:1.5, color:"#5b4a5c" };
// "Coupon sent Nov 23 · $300 off" where the button was: a plain line, the button's height, nothing to
// tap. On a wide screen its column is narrow: how much goes under the date, with no dot (src/index.css
// o-coupon-said draws both).
const SENT_LINE = { ...DONE_TEXT, lineHeight:1.25, padding:"5px 0", whiteSpace:"nowrap", textAlign:"center", alignSelf:"center" };
// A collector kept with no email (Andy, 2026-12-16, "290a": "Kept by name and address, and the email-only parts, like
// receipts and the Collectors Room, just skip them"). Each email-only step says so in one calm line, where it is asked
// for, and sends nothing. The lists pick a collector by their card's id, never by email: two collectors with no email are
// two people. Their card keeps its email as null (ClientsTab.jsx); an order with none keeps client_email "", the value
// the shop's own Privacy erase already writes for a sale with no email (api/_lib/erasePerson.js blankedSale).
const hasEmail = (v) => !!String(v ?? "").trim();
const NO_EMAIL_INVOICE = "No email on file: add one to send an invoice.";
const NO_EMAIL_SENT = "No email on file, so no email was sent.";
const NO_EMAIL_ASK = "No email on file, so nothing is sent to the collector.";
const NO_EMAIL_DB = "The new client wasn't saved, so the order wasn't either: the shop's database still asks every collector for an email. Add one to save them today; keeping collectors without one needs a one-time change by Andy.";
const NO_MAIL = "no-email";
// Right after Save Order (Andy, 2026-12-16: "when creating an order it should say immediately ship or do you want to ship
// or do you want to create a shipping label for this order immediately"). A Paid order is asked in its own window; the
// main button opens its Ship, the label's prices first, and nothing is bought without a tap on a price, as on its row.
// Not paid yet: no offer, one calm line (Andy's rule: "if a customer doesn't pay we do not ship period").
const SHIP_NOW_Q = "Saved. Ship this piece now?";
const SHIP_NOW_SAY = "The label prices come first: USPS, UPS and FedEx, side by side. Nothing is bought until you choose one.";
const SHIP_NOW_ADDRESS = "Its shipping address comes first. Add it, and the label prices open next.";
const SAVED_UNPAID = "Saved. It ships once it's paid.";
const sameName =(a, b) => !!String(a || "").trim() && String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
// onPending(n): told the Pending count of the list (its Pending chip) whenever it changes, for the red
// number on Admin's Orders tab (AdminPanel.jsx).
export default function OrdersTab({ data, action, onActionHandled, onPending }) {
  const catalog = data?.items || [];
  const [orders, setOrders] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  // What couldn't be read, said on the screen (never shown as an empty list), and whether the orders were.
  const [loadErr, setLoadErr] = useState("");
  const [ordersRead, setOrdersRead] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [adding, setAdding] = useState(false);
  const [sendingInvoice, setSendingInvoice] = useState(false);
  const [clientMode, setClientMode] = useState("select");
  const [selectedClient, setSelectedClient] = useState(null);
  const [clientUpdate, setClientUpdate] = useState({});
  const blank = { client_email:"", item_title:"", amount:"", status:"pending", notes:"" };
  const [form, setForm] = useState(blank);
  const [manual, setManual] = useState({ first:"", last:"", email:"", phone:"", address:"", city:"", state:"", zip:"", country:US_COUNTRY });
  const invBlank = { client_id:"", client_email:"", client_name:"", item_title:"", amount:"", notes:"", due_date:"", zelle_contact:"", stripe_link:"", pay_zelle:true, pay_venmo:false, pay_cashapp:false, pay_paypal:false, pay_stripe:false, newFirst:"", newLast:"", newEmail:"", newPhone:"", newAddress:"", newCity:"", newState:"", newZip:"", newCountry:"", newAddrOn:false, clientMode:"select" };
  const [inv, setInv] = useState(invBlank);
  // Send Invoice's own Paste to fill: the boxes it filled stay marked softly until each is touched, as in New Order.
  const [invGuessed, setInvGuessed] = useState([]);
  const iv = (k,v) => { setInv(x=>({...x,[k]:v})); setInvGuessed(g => (g.includes(k) ? g.filter(x => x !== k) : g)); };
  const ig = (k) => (invGuessed.includes(k) ? "fld is-guessed" : "fld");
  // A US ZIP that is not five numbers (2026-12-16: "0201" was saved): a calm note under its box once she is not typing in
  // it (ZipNote, AddressBox.jsx), and Save Order / Send Invoice wait for it. zipIn: the ZIP box being typed in now. The
  // keyboard a phone shows in it (zipKeys): numbers for a US address, the full keyboard anywhere else.
  const [zipIn, setZipIn] = useState("");
  const zipAt = (box, parts) => ({ inputMode: zipKeys(parts), onFocus: () => setZipIn(box), onBlur: () => setZipIn(z => (z === box ? "" : z)) });
  // A pasted block that holds an address (Andy's live test, 2026-12-14: it showed it as "check by hand" and kept
  // nothing): the Shipping Address boxes open under the name, filled in and editable, with the same State picker as
  // New Order, and Send Invoice saves it on the new collector and on the order, as Save Order does. No address in
  // the paste: those boxes stay closed and the invoice is sent as before (the collector adds it on the invoice page).
  const PASTED_INV = { first:"newFirst", last:"newLast", email:"newEmail", phone:"newPhone", street:"newAddress", city:"newCity", state:"newState", zip:"newZip", country:"newCountry" };
  const fillInvoice = (fields, keys) => {
    const address = keys.some(k => ["street","city","state","zip"].includes(k));
    setInv(x => ({ ...x, ...Object.fromEntries(keys.map(k => [PASTED_INV[k], fields[k]])),
      ...(address || x.newAddrOn ? { newAddrOn:true, newCountry: fields.country || x.newCountry || US_COUNTRY } : {}) }));
    setInvGuessed(keys.map(k => PASTED_INV[k]));
  };
  const clearInvoicePaste = () => {
    setInv(x => ({ ...x, newFirst:"", newLast:"", newEmail:"", newPhone:"", newAddress:"", newCity:"", newState:"", newZip:"", newCountry:"", newAddrOn:false }));
    setInvGuessed([]);
  };
  // PayPal is ticked on an invoice only once the shop's PayPal is saved (Admin -> Settings -> PayPal): the same rule
  // as the Cart's checkout (src/lib/payWays.js hasPayPal). Without it the invoice page shows no PayPal at all.
  const payPalSaved = hasPayPal(data?.settings);
  const [invSending, setInvSending] = useState(false);
  const [invSent, setInvSent] = useState("");
  // One timer for the "sent" line: a second invoice sent within 4s keeps its own line its full 4s (the first one's
  // timer used to wipe it, so the second send looked like it had said nothing).
  const msgTimer = useRef(null);
  const showMsg = (msg) => { setInvSent(msg); clearTimeout(msgTimer.current); msgTimer.current = setTimeout(() => setInvSent(""), 4000); };
  // What Send Invoice, Resend or Save Order could not do, said in red until the next try (it used to sit
  // in the "sent" box, styled as a success, or nowhere, and go away by itself).
  const [invErr, setInvErr] = useState("");
  const [addErr, setAddErr] = useState("");
  const [addBusy, setAddBusy] = useState(false);
  // The new client this screen already saved, by email (by name when it has none): when the order after it fails, the
  // next try saves the order without saving that client a second time.
  const savedClient = useRef("");
  const clientKey = (email, name) => hasEmail(email) ? String(email).trim().toLowerCase() : `name:${String(name || "").trim().toLowerCase()}`;
  const sameClient = (key) => !!key && savedClient.current === key;
  const pickedClient = (id) => (id === "" || id == null ? null : clients.find(c => String(c.id) === String(id)) || null);
  const errText = (e) => e?.message || e?.error_description || e?.details || e?.hint || "";
  const [resending, setResending] = useState({});
  const [statusErr, setStatusErr] = useState("");
  // By order id: a status saved for a collector with no email, said under the status (NO_EMAIL_SENT).
  const [mailNote, setMailNote] = useState({});
  // The one question open on this screen, or null; opening one closes any other. Never a
  // browser pop-up (Andy's standing rule): every question sits on the order itself.
  // { kind:"paid", id }: "Money arrived? Paid by:" for an order, or for + Add Order (id NEW_ORDER).
  // { kind:"resend", id }: "This invoice was sent already... Send it again?"
  // { kind:"ship", id }: "How did it go out?" (Carrier / Pickup / hand delivery), from the Status menu
  // { kind:"pickup", id }: "Pickup / hand delivery. Email <client>?" (Send / Not now)
  // { kind:"track", id }: "Email the tracking link to <client>?" (Send / Not now)
  // { kind:"untrack", id }: "Remove the tracking from this order?" (or the pickup / hand delivery)
  // { kind:"delete", id }: "Delete this order? This can't be undone."
  // { kind:"link", id }: the client's invoice link, with a copy button
  // { kind:"coupon", id }: "Email <buyer> a coupon, with their pieces?" and how much off (CouponAsk:
  //   Send / Cancel), on a "Didn't finish paying" row whose checkout has not had one: ONE per
  //   checkout, never a second
  // { kind:"shipnow", id }: "Saved. Ship this piece now?" (Ship now / Later), right after + Add Order saves a Paid order
  const [ask, setAsk] = useState(null);
  // "Send a coupon" (Andy, 2026-11-22: "maybe send them a coupon ?"): by order id, what the server
  // knows (api/_lib/unfinishedCoupon.js): { ref, sentAt, said, used, code, sizes, pieces, out }, loaded when
  // the list opens. couponShop: { choose, percent }, can the amount be chosen, and the shop's %; null
  // until it is known. couponNote: what the last tap did, by order id, { ok, text }.
  const [coupons, setCoupons] = useState({});
  const [couponShop, setCouponShop] = useState(null);
  const [couponNote, setCouponNote] = useState({});
  const asking = (kind, id) => ask?.kind === kind && ask?.id === id;
  // Tracking (Andy, 2026-11-17). track: the open tracking forms, by order id, each
  // { carrier, number, url, err, shipFrom }; shipFrom only when the form was opened by picking
  // Shipped in the Status menu. trackNote: what the last save did, by order id, { ok, text }.
  // trackBusy: the button working right now, by order id ("send", "save" or "clear").
  // saving: the same, read at once, so a second tap on Send can't send a second email.
  const [track, setTrack] = useState({});
  const [trackNote, setTrackNote] = useState({});
  const [trackBusy, setTrackBusy] = useState({});
  const saving = useRef(new Set());
  // Shipping address (Andy, 2026-11-17). shipFor: the order whose address pop-up is open, or null
  // (ShipAddressDialog). shipNote: what the last save did, by order id, { ok, text }.
  const [shipFor, setShipFor] = useState(null);
  const [shipNote, setShipNote] = useState({});
  // "Ship this piece" (ShipPanel: USPS, UPS and FedEx labels, the prices first), open in these orders' windows, by id.
  const [shipOpen, setShipOpen] = useState({});
  const toggleShip = (o) => setShipOpen(s => ({ ...s, [o.id]: !s[o.id] }));
  // What each shipment really cost the shop (ShipCost.jsx, Andy 2026-12-14), Admin only: costs by order id, read for
  // the whole list in ONE request (ship-costs); costsState "loading", "ok" or "failed"; costOpen: the orders whose
  // "Shipping cost (USD)" form is open. costsAgain: read them again (after a label is bought).
  const [costs, setCosts] = useState({});
  const [costsState, setCostsState] = useState("loading");
  const [costOpen, setCostOpen] = useState({});
  const [costsAgain, setCostsAgain] = useState(0);
  // "From Costa Rica" (ShipCost.jsx CrLine, Andy 2026-12-14), Admin only: by order id, read for the whole list in ONE
  // request (ship-cr), again when an order's status or tracking changes (an order that goes out is kept with its
  // figure then); crOpen: the orders whose box-and-quote panel is open.
  const [crs, setCrs] = useState({});
  const [crState, setCrState] = useState("loading");
  const [crOpen, setCrOpen] = useState({});
  // The order whose Details are open in its window (OrderDialog.jsx), or null.
  const [detailsFor, setDetailsFor] = useState(null);
  // The order whose "More" menu (Open, Link, Resend, Delete) is open, or null.
  const [menuFor, setMenuFor] = useState(null);
  const [invAmountHint, setInvAmountHint] = useState("e.g. 350");
  const [formAmountHint, setFormAmountHint] = useState("e.g. 350");

  const fmtDate   = (iso) => iso ? new Date(iso).toLocaleDateString("en-US",{year:"numeric",month:"long",day:"numeric"}) : "";

  const buildInvoiceEmail = (order, link) => invoiceEmail({
    invNum: invoiceNumber(order),
    invDate: fmtDate(order.created_at || new Date().toISOString()),
    firstName: order.client_name ? order.client_name.split(" ")[0] : "there",
    itemTitle: order.item_title,
    notes: order.notes,
    dueDate: order.due_date ? fmtDate(order.due_date + "T00:00:00") : "",
    amount: order.amount,
    link,
    pickup: isPickup(order),
  });
  const f = (k,v) => setForm(fm=>({...fm,[k]:v}));
  // Paste to fill (PasteToFill.jsx): the boxes it filled stay marked softly until each is touched, and Clear puts the
  // boxes back as they were before the paste. Nothing is saved until Save Order.
  const [guessed, setGuessed] = useState([]);
  const [pastedFrom, setPastedFrom] = useState(null);
  const [picGiven, setPicGiven] = useState(null);
  // "+ New client from a picture" in the client list opens the picture window from there (Andy, 2026-12-16).
  const [picAsk, setPicAsk] = useState(false); // what "From a picture" read: { text, picture } (below)
  const PASTED_TO = { first:"first", last:"last", email:"email", phone:"phone", street:"address", city:"city", state:"state", zip:"zip", country:"country" };
  const fillManual = (fields, keys) => {
    setPastedFrom(was => was || manual);
    setManual(fm => ({ ...fm, ...Object.fromEntries(keys.map(k => [PASTED_TO[k], fields[k]])) }));
    setGuessed(keys.map(k => PASTED_TO[k]));
  };
  const clearPasted = () => {
    if (pastedFrom) setManual(pastedFrom);
    setPastedFrom(null);
    setGuessed([]);
    setPicGiven(null);
  };
  const gf = (k) => (guessed.includes(k) ? "fld is-guessed" : "fld");
  // "From a picture" (PictureIntake.jsx, beside + Add Order; Andy, 2026-12-16): what it read opens New Order with a new
  // client, the paste box holding the words and the picture beside it, the boxes filled and marked. Nothing is saved
  // until Save Order. Let go of when the form closes.
  const fromPicture = (read) => {
    setSendingInvoice(false); setInvErr(""); setAddErr("");
    clearPasted();
    setAdding(true); setClientMode("manual"); f("client_email",""); setSelectedClient(null); setClientUpdate({});
    setPicGiven({ ...read });
  };
  useEffect(() => { if (!adding) setPicGiven(null); }, [adding]);
  // "From Telegram" (TelegramDrafts.jsx; Andy, 2026-12-16): a draft the shop's bot took opens New Order as "From a
  // picture" does, with the piece and the price it named. Save Order deletes the draft; Cancel keeps it waiting; a
  // picture or another draft opened instead lets go of it. A picture comes read as "From a picture" reads it: its
  // doubts, and what the handwriting reader read or its calm line (src/lib/readDetails.js), all handed on.
  const tgDraft = useRef(null);
  const fromTelegram = (d) => {
    fromPicture({ text: d.text, picture: d.picture, doubts: d.doubts, ai: d.ai, failed: d.failed, from: d.from });
    const it = d.piece ? catalog.find(i => String(i.title || "").trim().toLowerCase() === d.piece.trim().toLowerCase()) : null;
    if (d.piece) f("item_title", it ? it.title : d.piece);
    const price = d.price ?? (it ? sellPrice(it) : null);
    if (price !== null && price !== undefined) f("amount", String(price));
    tgDraft.current = d;
  };
  useEffect(() => { if (!adding || picGiven?.from !== tgDraft.current?.from) tgDraft.current = null; }, [adding, picGiven]);
  const m = (k,v) => { setManual(fm=>({...fm,[k]:v})); setGuessed(g => (g.includes(k) ? g.filter(x => x !== k) : g)); };
  const cu = (k,v) => setClientUpdate(fm=>({...fm,[k]:v}));
  // A suggestion or "Use this" under a street box (AddressBox.jsx) fills every address box of that form at once, each
  // one now chosen, no longer a guess. A saved client missing part of the address: only the missing boxes.
  const ADDR_KEYS = ["street","city","state","zip","country"];
  const pickManual = (p) => { setManual(fm=>({...fm, address:p.street, city:p.city, state:p.state, zip:p.zip, country:p.country})); setGuessed(g => g.filter(k => !["address",...ADDR_KEYS].includes(k))); };
  const pickInvoice = (p) => { setInv(x=>({...x, newAddress:p.street, newCity:p.city, newState:p.state, newZip:p.zip, newCountry:p.country})); setInvGuessed(g => g.filter(k => !["newAddress","newCity","newState","newZip","newCountry"].includes(k))); };
  const pickUpdate = (p) => setClientUpdate(fm=>({...fm, ...Object.fromEntries(ADDR_KEYS.map(k => [k === "street" ? "address" : k, p[k]]).filter(([k]) => missingFields.includes(k)))}));
  const load = async () => {
    if (!supabase) { setLoading(false); return; }
    try {
      const [ordersRes, clientsRes] = await Promise.all([
        supabase.from("Orders").select("*").order("created_at",{ascending:false}),
        supabase.from("Clients").select("*").order("name",{ascending:true})
      ]);
      // adminDb answers a failure with { error }; it never throws one. A list that couldn't be read
      // keeps what was on the screen and says so, instead of showing "No orders".
      if (!ordersRes.error) { setOrders(ordersRes.data||[]); setOrdersRead(true); }
      if (!clientsRes.error) setClients(clientsRes.data||[]);
      setLoadErr([ordersRes.error && `The orders couldn't be loaded just now (${ordersRes.error.message || "unknown error"}).`,
        clientsRes.error && `The clients' names couldn't be loaded just now (${clientsRes.error.message || "unknown error"}).`].filter(Boolean).join(" "));
    } catch(e) { console.error("Orders load:", e); setLoadErr(`The orders couldn't be loaded just now (${e?.message || "unknown error"}).`); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!action) return;
    if (action === "invoice") { setSendingInvoice(true); setAdding(false); }
    else if (action === "add") { setAdding(true); setSendingInvoice(false); }
    onActionHandled?.();
  }, [action]);
  // "More" (Link, Resend, Delete, Open the invoice) opens in the order's own window, like Details and Ship (Andy's live
  // test, 2026-12-14: the menu "opens over the next row's title"). That window closes on Escape, Close or a tap outside.

  const sendInvoice = async () => {
    const picked = inv.clientMode === "new" ? null : pickedClient(inv.client_id);
    const email = String(inv.clientMode === "new" ? inv.newEmail : picked?.email || "").trim();
    const name  = inv.clientMode === "new" ? `${inv.newFirst} ${inv.newLast}`.trim() : (picked?.name || "");
    setInvErr("");
    if ((inv.clientMode === "new" ? !email && !inv.newFirst.trim() : !picked) || !inv.item_title || !inv.amount) {
      setInvErr("Please select a client and fill in Artwork/Item and Amount.");
      return;
    }
    // A new client needs a First Name, as in Save Order: without one no client was saved and the order had no name.
    if (inv.clientMode === "new" && !inv.newFirst.trim()) { setInvErr("Please fill in the new client's First Name."); return; }
    // No email on file: an invoice is an email, so nothing is saved or sent.
    if (!hasEmail(email)) { setInvErr(NO_EMAIL_INVOICE); return; }
    // A new client's US ZIP that is not five numbers: nothing is saved or sent, and its note stands under its box.
    if (inv.clientMode === "new" && inv.newAddrOn && zipNote(invZipParts)) { setInvErr(ZIP_HELD); return; }
    setInvSending(true); setInvSent("");
    let order = null;
    try {
      // The address a paste brought in (and she checked), kept on the new collector and on the order.
      const newAddr = inv.clientMode === "new" && inv.newAddrOn ? { address:inv.newAddress, city:inv.newCity, state:inv.newState, zip:inv.newZip, country:inv.newCountry } : null;
      if (inv.clientMode === "new" && inv.newFirst && !sameClient(clientKey(email, name))) {
        const { error: clientErr } = await supabase.from("Clients").insert([{ name, email, phone:inv.newPhone, ...(newAddr || {}) }]);
        if (clientErr) throw clientErr;
        savedClient.current = clientKey(email, name);
      }
      const token = crypto.randomUUID();
      const link = `${window.location.origin}/?invoice=${token}`;
      const methods = ["zelle","venmo","cashapp","paypal","stripe"].filter(m => inv[`pay_${m}`]).filter(m => m !== "paypal" || payPalSaved).join(",");
      // The ship-to: the address on file for a client on the list; a new client's, when the paste brought one in
      // (otherwise the collector adds it on the invoice page).
      const shipTo = orderShipTo(inv.clientMode === "new" ? (newAddr && { ...newAddr, name, phone:inv.newPhone }) : picked);
      const { data: orderData, error: orderErr } = await supabase.from("Orders").insert([{
        ...shipTo,
        client_email: email, client_name: name,
        item_title: inv.item_title, amount: Number(inv.amount),
        notes: inv.notes, due_date: inv.due_date || null,
        status: "pending", invoice_token: token, invoice_approved: false,
        zelle_contact: inv.pay_zelle ? inv.zelle_contact : null,
        stripe_link: null, // card payments no longer use a pasted link (api/_lib/stripe.js)
        payment_methods: methods,
      }]).select().single();
      if (orderErr) throw orderErr;
      order = { ...orderData, client_name: name, created_at: orderData?.created_at || new Date().toISOString() };
      savedClient.current = "";
      await sendEmail({ to: email, subject: `Invoice ${invoiceNumber(order)} — ${inv.item_title} · Fonkiart`, ...buildInvoiceEmail(order, link), pieces: [order.item_title] });
      await load();
      setInv(invBlank); setInvGuessed([]); setSendingInvoice(false);
      showMsg(`Invoice sent to ${email}`);
    } catch(e) {
      console.warn("Send invoice:", e);
      const detail = errText(e);
      if (order) {
        // The invoice is saved; only its email failed. Send again from this form would save a second
        // order, so the form closes and the order's own Resend sends the email.
        setInv(invBlank); setSendingInvoice(false);
        setInvErr(`Invoice ${invoiceNumber(order)} was saved, but the email to ${email} didn't go out${detail ? ` (${detail})` : ""}. To try again, press More on that order, then ✉ Resend.`);
        await load();
      } else setInvErr(detail ? `Error sending invoice: ${detail}` : "Error sending invoice. Please try again.");
    }
    finally { setInvSending(false); }
  };

  const resendInvoice = async (order) => {
    if (!order.invoice_token) return;
    if (!hasEmail(order.client_email)) { setInvErr(NO_EMAIL_INVOICE); return; }
    setResending(r => ({...r, [order.id]: true}));
    setInvErr("");
    try {
      const link = `${window.location.origin}/?invoice=${order.invoice_token}`;
      await sendEmail({ to: order.client_email, subject: `Invoice ${invoiceNumber(order)} — ${order.item_title} · Fonkiart`, ...buildInvoiceEmail(order, link), pieces: [order.item_title] });
      showMsg(`Invoice resent to ${order.client_email}`);
    } catch { setInvErr("Error resending invoice."); }
    finally { setResending(r => ({...r, [order.id]: false})); }
  };

  const missingFields = selectedClient ? ["phone","address","city","state","zip","country"].filter(k => !selectedClient[k]) : [];
  // The ZIP a form is about to save, with the country and state it is read by: a client on the list missing their ZIP
  // (what was just typed, beside what is on file), and Send Invoice's new client.
  const updateZipParts = selectedClient ? { zip: clientUpdate.zip, country: clientUpdate.country ?? selectedClient.country, state: clientUpdate.state ?? selectedClient.state } : null;
  const invZipParts = { zip: inv.newZip, country: inv.newCountry, state: inv.newState };
  // Save Order. Each step reads the database's answer (adminDb never throws): what wasn't saved is said
  // and the form keeps what was typed. Nothing is saved until all it needs is filled in.
  const save = async () => {
    if (addBusy) return;
    setAddErr("");
    // The collector: a new one (an email is theirs to give, or not), or the card picked from the list, by its id.
    const picked = clientMode==="manual" ? null : selectedClient;
    const name = clientMode==="manual" ? `${manual.first} ${manual.last}`.trim() : String(picked?.name || "").trim();
    const email = String(clientMode==="manual" ? manual.email : picked?.email || "").trim();
    if (clientMode==="manual" ? !manual.first || !form.item_title : !picked || !form.item_title) {
      setAddErr(clientMode==="manual" ? "Please fill in the new client's First Name, and Artwork / Item." : "Please pick a client and fill in Artwork / Item.");
      return;
    }
    // The Amount, typed: the grey example in the box is not a price (an order saved without one had none).
    if (String(form.amount ?? "").trim() === "" || !(Number(form.amount) >= 0)) { setAddErr("Please fill in the Amount (USD)."); return; }
    // A US ZIP that is not five numbers: nothing is saved, and its note stands under its box.
    if (zipNote(clientMode==="manual" ? manual : missingFields.includes("zip") ? updateZipParts : null)) { setAddErr(ZIP_HELD); return; }
    setAddBusy(true);
    try {
      if (clientMode==="manual") {
        if (!sameClient(clientKey(email, name))) {
          const { error } = await supabase.from("Clients").insert([{ name, email: email || null, phone:manual.phone, address:manual.address, city:manual.city, state:manual.state, zip:manual.zip, country:manual.country }]);
          if (error) { setAddErr(!email && error.code === "23502" ? NO_EMAIL_DB : `The new client wasn't saved (${errText(error) || "unknown error"}), so the order wasn't either. Please try again.`); return; }
          savedClient.current = clientKey(email, name);
        }
      } else if (selectedClient && missingFields.length > 0 && Object.keys(clientUpdate).length > 0) {
        const { error } = await supabase.from("Clients").update(clientUpdate).eq("id", selectedClient.id);
        if (error) { setAddErr(`The client's details weren't saved (${errText(error) || "unknown error"}), so the order wasn't either. Please try again.`); return; }
      }
      // paid_method only with Paid, once "Paid by:" was answered (statusChange); never empty.
      const { paid_method, ...rest } = form;
      // The ship-to, from the client (orderShipTo): a new client's address as typed, or the address on file with
      // what was just filled in, so the order is not flagged "Needs address" (Andy, 2026-12-14).
      const shipTo = orderShipTo(clientMode==="manual" ? { ...manual, name:`${manual.first} ${manual.last}`.trim() } : { ...selectedClient, ...clientUpdate });
      // The saved row comes back (as Send Invoice's does), so its own window can ask "Ship this piece now?".
      const { data: made, error } = await supabase.from("Orders").insert([{...rest, ...statusChange(form.status, paid_method), ...shipTo, client_email:email, client_name:name || null}]).select().single();
      if (error) { setAddErr(`The order wasn't saved (${errText(error) || "unknown error"}). Please try again.`); return; }
      savedClient.current = "";
      const fromTg = tgDraft.current; tgDraft.current = null; fromTg?.done?.();
      const status = form.status || "pending";
      setForm(blank); setManual({first:"",last:"",email:"",phone:"",address:"",city:"",state:"",zip:"",country:US_COUNTRY}); setSelectedClient(null); setClientUpdate({}); setGuessed([]); setPastedFrom(null); setAdding(false); setClientMode("select");
      // On the list at once (the list is read again behind it), so its window can open over it.
      const row = made && typeof made === "object" && made.id != null ? made : null;
      if (row) setOrders(list => [row, ...list.filter(x => x.id !== row.id)]);
      load();
      if (status === "paid" && row) { setMenuFor(null); setDetailsFor(null); setAsk({ kind:"shipnow", id:row.id }); }
      else setAsk(a => a?.id === NEW_ORDER ? null : a);
      if (canMarkPaid(status)) showMsg(SAVED_UNPAID);
    } finally { setAddBusy(false); }
  };
  // The client's email for a status (src/lib/adminEmails.js statusEmailFor). Shipped and
  // Delivered carry the live tracking link whenever the order has tracking, so picking Shipped
  // in the Status menu after saving the tracking sends the link too. true once it was sent.
  // NO_MAIL when the order has no email on file: nothing is sent.
  const sendStatusEmail = async (order, status) => {
    const client = hasEmail(order.client_email) ? clients.find(c => c.email === order.client_email) : null;
    const name = client?.name?.split(" ")[0] || "there";
    const m = statusEmailFor({ status, order, name });
    if (!m) return false;
    if (!hasEmail(order.client_email)) return NO_MAIL;
    try {
      await sendEmail({ to: order.client_email, subject: m.subject, heading: m.heading, content: m.content, pieces: [order.item_title] });
      return true;
    } catch(e) { console.warn("Status email:", e); return false; }
  };
  // Only change the screen and email the client once the database has really saved it.
  // It used to ignore a failed save, so the client could be told something untrue.
  // paidMethod: how the money came, from "Paid by:" (the invoice then says "Paid by ...").
  const updateStatus = async (id, status, paidMethod, { email = true } = {}) => {
    setStatusErr("");
    const change = statusChange(status, paidMethod);
    const { error, notice } = await supabase.from("Orders").update(change).eq("id",id);
    if (error) { setStatusErr(`Could not save the new status (${error.message || "unknown error"}). Nothing was emailed.`); return false; }
    // Saved, but the server says something small was lost (the day it was paid): said, never silent.
    if (notice) setStatusErr(notice);
    setAsk(null);
    const order = orders.find(o => o.id === id);
    setOrders(orders.map(o=>o.id===id?{...o,...change}:o));
    setMailNote(dropId(id));
    if (order && email) sendStatusEmail(order, status).then(sent => { if (sent === NO_MAIL) setMailNote(n => ({ ...n, [id]: NO_EMAIL_SENT })); });
  };
  // The Status menus. "Paid" first asks "Paid by:", like ✓ Mark paid, and an order's "Shipped"
  // asks how it went out (askShip, below); until that is answered nothing is saved or emailed,
  // and the menu keeps showing the status it had (Cancel leaves it there). Every other status
  // saves at once, as before. An order whose payment method is already known (a card payment
  // flipped Shipped -> Paid) goes back to Paid quietly: no question, no second receipt (paidPick).
  const pickStatus = (order, status) => {
    if (status === "shipped") return askShip(order);
    const pick = paidPick(order, status);
    if (pick === "save") return updateStatus(order.id, status);
    if (pick === "save-quietly") return updateStatus(order.id, status, undefined, { email:false });
    setStatusErr(""); setAsk({ kind:"paid", id:order.id });
  };
  const pickNewOrderStatus = (status) => asksPaidMethod(status) ? setAsk({ kind:"paid", id:NEW_ORDER }) : f("status", status);
  // The one "Money arrived? Paid by:" question: ✓ Mark paid, the Status menus and + Add Order.
  const paidByAsk = (paymentMethods, onPick) => (
    <div className="mark-paid-ask">
      <span>Money arrived? Paid by:</span>
      {markPaidChoices(paymentMethods).map(([method, label]) => (
        <button key={method} className="tap mark-paid-yes" onClick={()=>onPick(method)}>{label}</button>
      ))}
      <button className="tap mark-paid-no" onClick={()=>setAsk(null)}>Cancel</button>
    </div>
  );
  // Resend asks first, in the same look: Andy, 2026-11-17, it should warn the invoice "was sent
  // already ... or ... was sent already and paid". "Send again" does exactly what Resend did.
  const resendAsk = (order) => !hasEmail(order.client_email) ? (
    <div className="mark-paid-ask">
      <span>{NO_EMAIL_INVOICE}</span>
      <button className="tap mark-paid-no" onClick={()=>setAsk(null)}>Close</button>
    </div>
  ) : (
    <div className="mark-paid-ask">
      <span>{resendQuestion(order.status)}</span>
      <button className="tap mark-paid-yes" onClick={()=>{ setAsk(null); resendInvoice(order); }}>Send again</button>
      <button className="tap mark-paid-no" onClick={()=>setAsk(null)}>Cancel</button>
    </div>
  );
  // Delete asks first, on the order itself (it used to be a browser pop-up). The order leaves
  // the screen only once the database has really deleted it.
  const deleteAsk = (order) => (
    <div className="mark-paid-ask">
      <span>Delete this order? This can&apos;t be undone.</span>
      <button className="tap ask-danger" onClick={()=>deleteOrder(order.id)}>Delete</button>
      <button className="tap mark-paid-no" onClick={()=>setAsk(null)}>Cancel</button>
    </div>
  );
  const deleteOrder = async (id) => {
    setAsk(null); setStatusErr("");
    const { error } = await supabase.from("Orders").delete().eq("id",id);
    if (error) { setStatusErr(`Could not delete the order (${error.message || "unknown error"}).`); return; }
    setOrders(list => list.filter(o=>o.id!==id));
  };
  // "🔗 Link": the client's invoice link, shown on the order with a copy button (it used to copy
  // and then pop up "Invoice link copied!"). Plain text, not a link: opening the client's own
  // link could confirm the invoice for them; "👁 Open" is the shop's read-only view.
  const linkAsk = (order) => {
    const link = invoiceLink(window.location.origin, order.invoice_token);
    return (
      <div className="mark-paid-ask ask-link">
        <span>The client&apos;s invoice link:</span>
        <span className="ask-link-url">{link}</span>
        <CopyButton text={link} label="Copy invoice link" caption="Copy link" />
        <button className="tap mark-paid-no" onClick={()=>setAsk(null)}>Close</button>
      </div>
    );
  };

  // ── Shipping and tracking (Andy, 2026-11-17: "if shipping was used ... check mark and activate
  // a box to enter the tracking number and should ask to send an email to the customer ... with
  // a live link to track the order", and "when marking an order as shipped it should ask for
  // tracking number or if it was a pickup delivery"). Two ways in, one save (saveShipping):
  //  - picking Shipped in an order's Status menu asks "How did it go out?": Carrier (the
  //    tracking form) or Pickup / hand delivery, then whether to email the client. The order
  //    becomes Shipped only then; Cancel leaves the status as it was, like "Paid by:".
  //  - the "Shipped with a carrier" tick box, on every order the money is in for (Paid, Shipped,
  //    Delivered), adds or edits the tracking.
  const clientLabel = (o) => o.client_name || clientName(o.client_email) || o.client_email || "the client";
  const editTrack = (id, patch) => setTrack(t => ({ ...t, [id]: { ...t[id], ...patch } }));
  // Typing the number fills the carrier menu in from it (withNumber, src/lib/tracking.js).
  const typeNumber = (id, number) => setTrack(t => ({ ...t, [id]: withNumber(t[id], number) }));
  const noteTrack = (id, note) => setTrackNote(n => ({ ...n, [id]: note }));
  // One save at a time per order: false when this order is already saving.
  const startBusy = (id, what) => {
    if (saving.current.has(id)) return false;
    saving.current.add(id); setTrackBusy(b => ({ ...b, [id]: what }));
    return true;
  };
  const endBusy = (id) => { saving.current.delete(id); setTrackBusy(b => { const next = { ...b }; delete next[id]; return next; }); };
  // The form, filled in with what the order has saved (a pickup has no carrier to show).
  const formFrom = (o) => ({ carrier: o.tracking_carrier && !isPickup(o) ? o.tracking_carrier : "", number: o.tracking_number || "", url: o.tracking_url || "", err: "" });
  const openTrack = (o) => { noteTrack(o.id, null); setTrack(t => ({ ...t, [o.id]: formFrom(o) })); };
  const closeTrack = (id) => {
    setTrack(t => { const next = { ...t }; delete next[id]; return next; });
    setAsk(a => a?.id === id && (a.kind === "track" || a.kind === "pickup") ? null : a);
  };
  // A form opened from the Status menu saves the order as Shipped. It counts only while the order
  // still has the status it had then: a status picked in the menu since ends it.
  const fromMenu = (o) => track[o.id]?.shipFrom === (o.status || "pending");
  const askShip = (o) => { setStatusErr(""); noteTrack(o.id, null); setAsk({ kind:"ship", id:o.id }); };
  // "Carrier": the tracking form (anything already typed in it stays).
  const shipByCarrier = (o) => {
    setTrack(t => ({ ...t, [o.id]: { ...(t[o.id] ?? formFrom(o)), err:"", shipFrom:o.status || "pending" } }));
    setAsk(null);
  };
  // Save: check what was typed, then ask before emailing anyone.
  const askTrack = (o) => {
    const { problem } = trackingFields(track[o.id]);
    editTrack(o.id, { err: problem || "" });
    if (!problem) { setStatusErr(""); setAsk({ kind:"track", id:o.id }); }
  };
  // Send (email: true) or Not now (false); what each one saves is trackingSave (src/lib/tracking.js).
  // The status goes in the same save, never through the Status menu's own save (that sends its
  // own email), so the client gets one email at most. showError: where a failed save is told.
  const saveShipping = async (o, fields, { email, ship }, showError) => {
    const { change, emailStatus } = trackingSave(o, fields, { email, ship });
    const what = isPickup(fields) ? PICKUP_LABEL : "the tracking";
    if (!startBusy(o.id, email ? "send" : "save")) return;
    try {
      const { error } = await supabase.from("Orders").update(change).eq("id", o.id);
      if (error) { setAsk(null); showError(`Could not save ${what} (${error.message || "unknown error"}). Nothing was emailed.`); return; }
      setOrders(list => list.map(x => x.id === o.id ? { ...x, ...change } : x));
      closeTrack(o.id);
      const saved = isPickup(fields) ? `Saved as ${PICKUP_LABEL}` : "Tracking saved";
      const marked = change.status ? " The order is now Shipped." : "";
      if (!emailStatus) { noteTrack(o.id, { ok: true, text: `✓ ${saved}. No email was sent.${marked}` }); return; }
      const sent = await sendStatusEmail({ ...o, ...change }, emailStatus);
      if (sent === NO_MAIL) { noteTrack(o.id, { ok: true, text: `✓ ${saved}. ${NO_EMAIL_SENT}${marked}` }); return; }
      noteTrack(o.id, sent
        ? { ok: true, text: `✓ ${saved} and emailed to ${o.client_email}.${marked}` }
        : { ok: false, text: `⚠ ${saved}, but the email to ${o.client_email} could not be sent.${marked}` });
    } finally { endBusy(o.id); }
  };
  const saveTrack = (o, email) => {
    if (saving.current.has(o.id)) return;
    const { fields, problem } = trackingFields(track[o.id]);
    if (problem) { setAsk(null); editTrack(o.id, { err: problem }); return; }
    return saveShipping(o, fields, { email, ship: fromMenu(o) }, err => editTrack(o.id, { err }));
  };
  const savePickup = (o, email) => saveShipping(o, PICKUP_FIELDS, { email, ship: true }, err => noteTrack(o.id, { ok: false, text: `⚠ ${err}` }));
  // Clear: asks first, then removes all three. No email, and the status stays.
  const clearTrack = async (o) => {
    if (!startBusy(o.id, "clear")) return;
    const what = isPickup(o) ? PICKUP_LABEL : "Tracking";
    try {
      const { error } = await supabase.from("Orders").update(NO_TRACKING).eq("id", o.id);
      setAsk(null);
      if (error) { noteTrack(o.id, { ok: false, text: `⚠ Could not remove it (${error.message || "unknown error"}).` }); return; }
      setOrders(list => list.map(x => x.id === o.id ? { ...x, ...NO_TRACKING } : x));
      noteTrack(o.id, { ok: true, text: `✓ ${what} removed.` });
    } finally { endBusy(o.id); }
  };
  // ── Admin -> Orders, one glance per order (Andy, 2026-11-18: "it's a mess it's too much it's not intuitive"; and
  // 2026-12-14, on the shipping column: "all this ins NOT intuitive neither is well organized neither makes sense !").
  // The row says the piece, the collector, the amount, the Status, where it goes and ONE next step (nextStep,
  // src/lib/orderRow.js): Add address, Ship, its tracking link, Add tracking, or nothing. One quiet figure may stay: what
  // shipping really cost, once known. Everything else (the address in full, the tracking's Label / Edit / Remove, the
  // costs, From Costa Rica and the notes) waits in Details, and every question and form opens in the order's own
  // window (OrderDialog.jsx), never dropped open under the row.

  // The tracking as it reads: the carrier (or Pickup / hand delivery) and its live link.
  const trackingShown = (o) => {
    const link = orderTrackingLink(o);
    const { carrier, number } = orderTracking(o);
    // A web address may break after its dots (track.<wbr>example.<wbr>com), never inside a word.
    const shown = carrier === "other"
      ? (link ? new URL(link).hostname.split(".").flatMap((part, i) => i ? [".", <wbr key={i} />, part] : [part]) : "")
      : number;
    return (<>
      <span className="o-carrier">{isPickup(o) ? PICKUP_LABEL : carrier === "other" ? "Tracking link" : carrierLabel(carrier) || "Tracking"}</span>
      {!isPickup(o) && shown && (link
        ? <a className="track-link" href={link} target="_blank" rel="noopener noreferrer">{shown} ↗</a>
        : <span className="o-track-no">{shown}</span>)}
    </>);
  };
  // The one quiet figure the row keeps: what sending it really cost, once known (the rest is in Details).
  const costHint = (o) => {
    const amount = costsState === "ok" && shipsCounted(o, costs[o.id]) ? costAmount(costs[o.id]) : null;
    return amount === null ? null : <span className="o-cost-hint">Shipping ${amount.toFixed(2)}</span>;
  };
  // "Ship": ONE way in to send a piece, where "Shipped with a carrier" and "Ship this piece" used to sit side by side.
  // The order's window opens on the choice: buy the label here, shipped another way (its tracking), or a pickup.
  const openShipping = (o) => { setStatusErr(""); noteTrack(o.id, null); setMenuFor(null); setDetailsFor(null); setAsk({ kind:"ship", id:o.id }); };
  const openDetails = (o) => { setMenuFor(null); setDetailsFor(o.id); };
  const nextCell = (o) => {
    const step = nextStep(o);
    return (
      <div className="o-next">
        {step === "address" && <button className="tap o-btn o-next-btn is-address" onClick={()=>openShip(o)}>Add address</button>}
        {step === "ship" && <button className="tap o-btn o-btn-ink o-next-btn" aria-haspopup="dialog" onClick={()=>openShipping(o)}>Ship</button>}
        {step === "tracking" && <button className="tap o-btn o-next-btn" aria-haspopup="dialog" onClick={()=>openShipping(o)}>Add tracking</button>}
        {step === "out" && <div className="o-track">{trackingShown(o)}</div>}
        {costHint(o)}
      </div>
    );
  };
  // The ways a piece goes out, in the Ship window. Picking one shows its own form under the choice.
  const dropId = (id) => (m) => { const next = { ...m }; delete next[id]; return next; };
  const chooseWay = (o, way) => {
    noteTrack(o.id, null);
    if (way === "label") { setTrack(dropId(o.id)); setShipOpen(sh => ({ ...sh, [o.id]: true })); return; }
    setShipOpen(dropId(o.id));
    if (way === "track") { shipByCarrier(o); return; }
    setTrack(dropId(o.id)); setAsk({ kind:"pickup", id:o.id });
  };
  // The panel's shipping questions and the tracking form (the panel opens under the order).
  const trackPanel = (o) => {
    const draft = track[o.id];
    const doing = trackBusy[o.id];
    const busy = !!doing;
    const sending = doing === "send" ? "Sending…" : "Send";
    const notNow = doing === "save" ? "Saving…" : "Not now";
    return (<>
      {asking("pickup", o.id) ? (
        <div className="mark-paid-ask">
          {hasEmail(o.client_email) ? (<>
            <span>{PICKUP_LABEL}. Email {clientLabel(o)}?</span>
            <button className="tap mark-paid-yes" onClick={()=>savePickup(o, true)} disabled={busy}>{sending}</button>
            <button className="tap mark-paid-no" onClick={()=>savePickup(o, false)} disabled={busy}>{notNow}</button>
          </>) : (<>
            <span>{PICKUP_LABEL}. {NO_EMAIL_ASK}</span>
            <button className="tap mark-paid-yes" onClick={()=>savePickup(o, false)} disabled={busy}>{doing === "save" ? "Saving…" : "Save"}</button>
          </>)}
          <button className="tap mark-paid-no" onClick={()=>setAsk(null)} disabled={busy}>Cancel</button>
        </div>
      ) : draft ? (
        <div className="track">
          <span className="o-panel-head">{hasTrackingSaved(o) && !fromMenu(o) ? "Edit the tracking" : "Its carrier and tracking"}</span>
          <div className="track-form">
            <select aria-label="Carrier" value={draft.carrier} onChange={e=>editTrack(o.id, { carrier:e.target.value, err:"", guessed:false })}>
              <option value="">Carrier…</option>
              {CARRIERS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
            {draft.carrier === "other"
              ? <input type="url" inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false} aria-label="Tracking link" placeholder="Tracking link, e.g. https://…"
                  value={draft.url} onChange={e=>editTrack(o.id, { url:e.target.value, err:"" })} />
              : <input type="text" autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-label="Tracking number" placeholder="Tracking number"
                  value={draft.number} onChange={e=>typeNumber(o.id, e.target.value)} />}
            <button className="tap track-save" onClick={()=>askTrack(o)} disabled={busy}>Save</button>
            <button className="tap track-btn" onClick={()=>closeTrack(o.id)} disabled={busy}>Cancel</button>
          </div>
          {draft.err && <p className="track-err" role="alert">⚠ {draft.err}</p>}
          {asking("track", o.id) && (
            <div className="mark-paid-ask">
              {hasEmail(o.client_email) ? (<>
                <span>Email the tracking link to {clientLabel(o)}?</span>
                <button className="tap mark-paid-yes" onClick={()=>saveTrack(o, true)} disabled={busy}>{sending}</button>
                <button className="tap mark-paid-no" onClick={()=>saveTrack(o, false)} disabled={busy}>{notNow}</button>
              </>) : (<>
                <span>{NO_EMAIL_ASK}</span>
                <button className="tap mark-paid-yes" onClick={()=>saveTrack(o, false)} disabled={busy}>{doing === "save" ? "Saving…" : "Save"}</button>
              </>)}
            </div>
          )}
        </div>
      ) : null}
      {!draft && asking("untrack", o.id) && (
        <div className="mark-paid-ask">
          <span>{isPickup(o) ? `Remove “${PICKUP_LABEL}” from this order?` : "Remove the tracking from this order?"}</span>
          <button className="tap ask-danger" onClick={()=>clearTrack(o)} disabled={busy}>{doing === "clear" ? "Removing…" : "Remove"}</button>
          <button className="tap mark-paid-no" onClick={()=>setAsk(null)}>Cancel</button>
        </div>
      )}
    </>);
  };
  // ── Shipping address: "Ship to", on every order (Andy, 2026-11-17: "also make sure in the
  // admin and for the user can add the shipping address !"). Add or Edit opens the address pop-up,
  // filled in with what is known: the client's saved address (Admin -> Clients) or their other
  // orders (shipPrefill; this is what "Use the client's saved address" did in one tap). No email.
  // The client can also add it on their invoice page.
  const clientOf = (o) => {
    if (hasEmail(o.client_email)) return clients.find(c => String(c.email || "").toLowerCase() === String(o.client_email || "").toLowerCase());
    const named = clients.filter(c => !hasEmail(c.email) && sameName(c.name, o.client_name));
    return named.length === 1 ? named[0] : undefined;
  };
  const noteShip = (id, note) => setShipNote(n => ({ ...n, [id]: note }));
  // The order whose address is being added on the way to Ship ("Saved. Ship this piece now?" with no address yet): once
  // it is saved, its Ship opens. Cancel ends it there.
  const shipAfter = useRef(null);
  const openShip = (o) => { noteShip(o.id, null); setMenuFor(null); setShipFor(o.id); };
  const closeShip = () => { shipAfter.current = null; setShipFor(null); };
  // Saves the address; null when it worked (the pop-up closes), or what went wrong.
  const saveShipTo = async (o, fields, done) => {
    if (!startBusy(o.id, "ship")) return null;
    try {
      const { error } = await supabase.from("Orders").update(fields).eq("id", o.id);
      if (error) return `Could not save the address (${error.message || "unknown error"}).`;
      setOrders(list => list.map(x => x.id === o.id ? { ...x, ...fields } : x));
      const thenShip = shipAfter.current === o.id;
      closeShip();
      noteShip(o.id, { ok: true, text: done });
      if (thenShip) shipLabelNow(o);
      return null;
    } finally { endBusy(o.id); }
  };
  // "Ship now": the order's Ship window, on "Buy the label here", its prices coming in (ShipPanel). The other ways stay
  // one tap away above them. No address yet: the address first (ShipAddressDialog), then this.
  const shipLabelNow = (o) => { openShipping(o); chooseWay(o, "label"); };
  const shipNow = (o) => {
    if (hasShipAddress(o)) { shipLabelNow(o); return; }
    setAsk(null); openShip(o); shipAfter.current = o.id;
  };
  const shipNowAsk = (o) => {
    const where = hasShipAddress(o);
    return (
      <div className="o-shipnow">
        <p className="o-shipnow-say">{where ? SHIP_NOW_SAY : SHIP_NOW_ADDRESS}</p>
        <div className="o-shipnow-btns">
          <button type="button" className="tap o-btn o-btn-ink o-shipnow-go" onClick={()=>shipNow(o)}>{where ? "Ship now" : "Add address, then ship"}</button>
          <button type="button" className="tap o-btn o-shipnow-later" onClick={()=>setAsk(null)}>Later</button>
        </div>
      </div>
    );
  };
  // "Ship to": the orange flag and Add while the order still has to go out and has no address
  // (needsAddress, src/lib/orderRow.js), else the short address and Edit (the whole address is in
  // the pop-up, and in the tooltip), else a quiet "No address" and Add.
  const shipToCell = (o) => {
    const note = shipNote[o.id];
    return (<>
      {hasShipAddress(o) ? (
        <div className="o-shipto-text">
          <span className="o-ship-short" title={shipLines(o).join("\n")}>{shipShort(o)}</span>{" "}
          <button className="tap o-link" aria-label="Edit the shipping address" onClick={()=>openShip(o)}>Edit</button>
        </div>
      ) : needsAddress(o) ? (
        <div className="o-shipto o-shipto-flag">
          <span className="order-flag"><span className="order-flag-dot" aria-hidden="true" />Needs address</span>
        </div>
      ) : (
        <div className="o-shipto-text">
          <span className="o-quiet">{isPickup(o) ? PICKUP_LABEL : "No address"}</span>{" "}
          {!isPickup(o) && <button className="tap o-link" aria-label="Add the shipping address" onClick={()=>openShip(o)}>Add</button>}
        </div>
      )}
      {note && <p className={note.ok ? "o-saved" : "track-err"} role="status">{note.text}</p>}
    </>);
  };
  // Details opens the order's window; More holds Open (the collector's invoice page), Link, Resend and Delete (last, in
  // red). The notes are in Details.
  const pickFromMenu = (kind, o) => { setMenuFor(null); setAsk({ kind, id:o.id }); };
  const actionsCell = (o) => (
    <div className="o-actions-in">
      {unfinishedCard(o) && couponCell(o)}
      <button className="tap o-btn o-details-btn" aria-haspopup="dialog" onClick={()=>openDetails(o)}>Details</button>
      <button className="tap o-btn o-more-btn" aria-haspopup="dialog" aria-expanded={menuFor === o.id} onClick={()=>openMore(o)}>More</button>
    </div>
  );
  const openMore = (o) => { closeSheet(o); setDetailsFor(null); setAsk(null); setMenuFor(o.id); };
  // The "More" window's list: each one opens its own question in the same window.
  const moreList = (o) => (
    <div className="o-more-list" role="group" aria-label="More for this order">
      {o.invoice_token && (
        <a className="tap" href={invoiceLink(window.location.origin, o.invoice_token, { shopView: true })} target="_blank" rel="noopener noreferrer" onClick={()=>setMenuFor(null)}>👁 Open the invoice</a>
      )}
      {o.invoice_token && <button className="tap" onClick={()=>pickFromMenu("link", o)}>🔗 Link</button>}
      {o.invoice_token && <button className="tap" onClick={()=>pickFromMenu("resend", o)} disabled={resending[o.id]}>{resending[o.id] ? "Sending…" : "✉ Resend"}</button>}
      <button className="tap o-menu-danger" onClick={()=>pickFromMenu("delete", o)}>Delete</button>
    </div>
  );
  // ── The coupon for a checkout that wasn't finished. Only on Andy's tap, asked on the order
  // itself (never a browser pop-up), with how much off (CouponAsk.jsx). ONCE per checkout: once it
  // has gone, every row of it shows "Coupon sent <date> · <how much>" as a plain line, with no
  // button, and the server never sends a second.
  const noteCoupon = (id, note) => setCouponNote(n => ({ ...n, [id]: note }));
  const askCoupon = (o) => { noteCoupon(o.id, null); setMenuFor(null); setAsk({ kind:"coupon", id:o.id }); };
  // Every row of the checkout `ref` learns what the server said (its rows share one coupon).
  const markCheckout = (o, ref, v) => setCoupons(c => {
    const next = { ...c, [o.id]: { ...(c[o.id] || {}), ref } };
    return Object.fromEntries(Object.entries(next).map(([id, x]) => [id, x?.ref === ref ? { ...x, ...v } : x]));
  });
  // choice: { percent } or { dollars }, or {} for what their code gives, the shop's % (CouponAsk.jsx).
  const sendCoupon = async (o, choice) => {
    setAsk(null);
    if (!startBusy(o.id, "coupon")) return;
    try {
      const r = await adminAction("coupon-send", { id: o.id, ...choice });
      if (r.sent) {
        markCheckout(o, r.ref, { sentAt: r.sentAt, said: r.said, used: false, code: r.code });
        noteCoupon(o.id, r.noted
          ? { ok: true, text: `✓ Coupon ${r.code} (${r.said}) sent to ${r.to}.` }
          : { ok: false, text: `Sent to ${r.to}, but the shop could not save that it was sent. After a reload this row may show the button again: don't send a second one.` });
      } else if (r.why === "sent") {
        markCheckout(o, r.ref, { sentAt: r.sentAt, said: r.said });
        noteCoupon(o.id, { ok: true, text: `A coupon already went for this checkout on ${shortDate(r.sentAt)}, so nothing more was sent.` });
      } else if (r.why === "used") {
        setCoupons(c => ({ ...c, [o.id]: { ...(c[o.id] || {}), used: true, code: r.code } }));
        noteCoupon(o.id, { ok: false, text: `Their coupon ${r.code} was already used, so nothing was sent.` });
      } else if (r.why === "less") {
        noteCoupon(o.id, { ok: false, text: `Their coupon already gives ${r.now}, so it can't be less. Nothing was sent.` });
      } else if (r.why === "out") {
        setCoupons(c => ({ ...c, [o.id]: { ...(c[o.id] || {}), out: true } }));
        noteCoupon(o.id, { ok: false, text: "They asked not to get coupons, so nothing was sent." });
      } else {
        noteCoupon(o.id, { ok: false, text: "Their pieces have sold since, so nothing was sent." });
      }
    } catch (e) {
      noteCoupon(o.id, { ok: false, text: `Could not send the coupon (${e?.message || "unknown error"}).` });
    } finally { endBusy(o.id); }
  };
  const couponAsk = (o) => {
    const c = coupons[o.id];
    const to = o.client_email || "the buyer";
    // Asked before the list knew it had gone already: say so; there is nothing to send.
    if (c?.sentAt) return (
      <div className="mark-paid-ask">
        <span>A coupon went to {to} on {shortDate(c.sentAt)}. One per checkout, so there is nothing more to send.</span>
        <button className="tap mark-paid-no" onClick={()=>setAsk(null)}>Close</button>
      </div>
    );
    if (c?.out) return (
      <div className="mark-paid-ask">
        <span>They asked not to get coupons, so there is nothing to send.</span>
        <button className="tap mark-paid-no" onClick={()=>setAsk(null)}>Close</button>
      </div>
    );
    if (c?.used) return (
      <div className="mark-paid-ask">
        <span>Their coupon {c.code} was already used, so there is nothing to send. To send it, reset it under Leads first.</span>
        <button className="tap mark-paid-no" onClick={()=>setAsk(null)}>Close</button>
      </div>
    );
    return <CouponAsk to={to} coupon={c} shop={couponShop} percent={data?.settings?.couponDiscount ?? 15}
      onSend={choice => sendCoupon(o, choice)} onCancel={()=>setAsk(null)} />;
  };
  // Its place on a "Didn't finish paying" row: the button, until the checkout's coupon has gone;
  // then a plain line saying when and how much (no button: never a second). One sent before amounts
  // could be chosen says when only. They asked for no more coupons (Unsubscribe): a plain line too.
  // Their code already used: the button says so, and its tap only explains.
  const sentDay = (iso) => new Date(iso).toLocaleDateString("en-US", { month:"short", day:"numeric" });
  const couponCell = (o) => {
    const c = coupons[o.id];
    if (c?.sentAt) return <span className="o-coupon-sent" style={SENT_LINE}>Coupon sent {sentDay(c.sentAt)}{c.said && <> <span className="o-coupon-said">{c.said}</span></>}</span>;
    if (c?.out) return <span className="o-coupon-out" style={SENT_LINE}>Asked not to get coupons</span>;
    const busy = trackBusy[o.id] === "coupon";
    return (
      <button className="tap o-btn o-coupon" aria-expanded={asking("coupon", o.id)} onClick={()=>askCoupon(o)} disabled={busy}>
        {busy ? "Sending…" : c?.used ? "Coupon already used" : "✉ Send a coupon"}
      </button>
    );
  };
  // The panel under an order: since 2026-12-14 the order's own window (OrderDialog.jsx), never under the row. Open
  // while one of its questions, forms or messages is, or its Details.
  const shipView = (o) => asking("ship", o.id) || asking("pickup", o.id) || !!shipOpen[o.id] || !!track[o.id] || asking("untrack", o.id);
  const panelOpen = (o) => menuFor === o.id || detailsFor === o.id || ask?.id === o.id || !!shipOpen[o.id] || !!costOpen[o.id] || (!!crOpen[o.id] && !!crs[o.id]) || !!track[o.id] || !!trackNote[o.id] || !!couponNote[o.id];
  const closeSheet = (o) => {
    setMenuFor(m => m === o.id ? null : m);
    setAsk(a => a?.id === o.id ? null : a);
    setDetailsFor(d => d === o.id ? null : d);
    [setShipOpen, setCostOpen, setCrOpen, setTrack, setTrackNote, setCouponNote].forEach(set => set(dropId(o.id)));
  };
  const sheetTitle = (o) => asking("shipnow", o.id) ? SHIP_NOW_Q
    : asking("paid", o.id) ? "Mark paid"
    : asking("resend", o.id) ? "Send the invoice again"
    : asking("link", o.id) ? "The collector's invoice link"
    : asking("delete", o.id) ? "Delete this order"
    : asking("coupon", o.id) ? "Send a coupon"
    : menuFor === o.id ? "More for this order"
    : detailsFor === o.id ? "Order details"
    : shipView(o) || trackNote[o.id] ? (hasTrackingSaved(o) ? "Shipping" : "Ship this piece")
    : orderRef(o);
  // Ship: how it goes out, then that way's own form (the label and its prices, the tracking, or the pickup's email).
  const shipChoice = (o) => {
    const via = shipOpen[o.id] ? "label" : track[o.id] ? "track" : asking("pickup", o.id) ? "pickup" : null;
    const way = (key, name, what) => (
      <button type="button" className={`tap o-way${via === key ? " is-on" : ""}`} aria-pressed={via === key} onClick={()=>chooseWay(o, key)}>
        <span className="o-way-name">{name}</span><span className="o-way-what">{what}</span>
      </button>
    );
    return (
      <div className="o-ship">
        {!hasTrackingSaved(o) && (
          <div className="o-ways" role="group" aria-label="How is it going out?">
            <p className="o-ways-q">How is it going out?</p>
            <div className="o-ways-in">
              {way("label", "Buy the label here", "USPS, UPS or FedEx, prices first")}
              {way("track", "Shipped another way", "Add its tracking number")}
              {way("pickup", PICKUP_LABEL, "No carrier, no label")}
            </div>
          </div>
        )}
        {shipOpen[o.id] && shipPanel(o)}
        {trackPanel(o)}
      </div>
    );
  };
  const shipPanel = (o) => (
    <ShipPanel bare order={o} art={findArtwork(catalog, o.item_title)}
      onLabel={(t) => { if (t) setOrders(list => list.map(x => x.id === o.id ? { ...x, ...t } : x)); setCostsAgain(n => n + 1); }}
      onMarkShipped={() => { setShipOpen(dropId(o.id)); shipByCarrier(o); }} />
  );
  // Details: Shipping (where to, the tracking, the label, what it really cost), From Costa Rica, then the notes.
  const detailsView = (o) => (<>
    <section className="o-sec" aria-label="Shipping">
      <h3 className="o-sec-head">Shipping</h3>
      <div className="o-sec-row">
        <span className="o-sec-k">Ship to</span>
        <span className="o-sec-v">{hasShipAddress(o) ? shipLines(o).join(", ") : isPickup(o) ? PICKUP_LABEL : "No address yet"}</span>
        {!isPickup(o) && <button className="tap o-link" aria-label={hasShipAddress(o) ? "Edit the shipping address" : "Add the shipping address"} onClick={()=>openShip(o)}>{hasShipAddress(o) ? "Edit" : "Add"}</button>}
      </div>
      <div className="o-sec-row">
        <span className="o-sec-k">Tracking</span>
        {hasTrackingSaved(o) ? (<>
          <span className="o-sec-v o-track">{trackingShown(o)}</span>
          <span className="o-inline-btns">
            {!isPickup(o) && <button className="tap o-link" aria-expanded={!!shipOpen[o.id]} onClick={()=>toggleShip(o)}>Label</button>}
            <button className="tap o-link" onClick={()=>openTrack(o)}>Edit</button>
            <button className="tap o-link" onClick={()=>{ noteTrack(o.id, null); setAsk({ kind:"untrack", id:o.id }); }}>Remove</button>
          </span>
        </>) : (<>
          <span className="o-sec-v o-quiet">Not sent yet</span>
          <button className="tap o-link" aria-haspopup="dialog" onClick={()=>openShipping(o)}>Ship…</button>
        </>)}
      </div>
      {shipOpen[o.id] && shipPanel(o)}
      {trackPanel(o)}
      {costsState === "ok" && shipsCounted(o, costs[o.id]) && (
        <ShipCostLine cost={costs[o.id]} open={!!costOpen[o.id]} onOpen={() => setCostOpen(c => ({ ...c, [o.id]: !c[o.id] }))} />
      )}
      {costOpen[o.id] && (
        <ShipCostForm order={o} cost={costs[o.id]} onClose={() => setCostOpen(dropId(o.id))}
          onSaved={(cost) => {
            setCosts(c => { const next = { ...c }; if (cost) next[o.id] = cost; else delete next[o.id]; return next; });
            setCostOpen(dropId(o.id));
          }} />
      )}
    </section>
    {crState === "ok" && crs[o.id] && (
      <section className="o-sec" aria-label="From Costa Rica">
        <h3 className="o-sec-head">From Costa Rica</h3>
        <p className="o-sec-lede">{CR_COMPARE}</p>
        <CrLine cr={crs[o.id]} open={!!crOpen[o.id]} onOpen={() => setCrOpen(c => ({ ...c, [o.id]: !c[o.id] }))} />
        {crOpen[o.id] && (
          <CrPanel order={o} cr={crs[o.id]} onClose={() => setCrOpen(dropId(o.id))}
            onSaved={(cr) => { setCrs(c => ({ ...c, [o.id]: cr })); setCrOpen(dropId(o.id)); }} />
        )}
      </section>
    )}
    <section className="o-sec" aria-label="Notes">
      <h3 className="o-sec-head">Notes</h3>
      <p className="o-notes-text">{o.notes || "No notes on this order."}</p>
    </section>
  </>);
  const panel = (o) => {
    const note = trackNote[o.id];
    const sent = couponNote[o.id];
    return (
      <div className="o-panel">
        {menuFor === o.id && moreList(o)}
        {asking("shipnow", o.id) && shipNowAsk(o)}
        {asking("paid", o.id) && paidByAsk(o.payment_methods, method => updateStatus(o.id, "paid", method))}
        {asking("resend", o.id) && resendAsk(o)}
        {asking("link", o.id) && linkAsk(o)}
        {asking("delete", o.id) && deleteAsk(o)}
        {asking("coupon", o.id) && couponAsk(o)}
        {detailsFor === o.id ? detailsView(o) : shipView(o) && shipChoice(o)}
        {note && <p className={note.ok ? "track-ok" : "track-err"} role="status">{note.text}</p>}
        {sent && (sent.ok ? <p style={DONE_TEXT} role="status">{sent.text}</p> : <p className="track-err" role="status">{sent.text}</p>)}
      </div>
    );
  };
  const clientName = (email) => (hasEmail(email) ? clients.find(c => c.email === email)?.name : undefined);
  const matches = (o) => o.client_email?.toLowerCase().includes(search.toLowerCase()) ||
    o.client_name?.toLowerCase().includes(search.toLowerCase()) ||
    o.item_title?.toLowerCase().includes(search.toLowerCase()) ||
    clientName(o.client_email)?.toLowerCase().includes(search.toLowerCase());
  // "Didn't finish paying" (Andy, 2026-11-20, "2am"): a Cart card checkout the buyer started and
  // never paid (unfinishedCard, src/lib/orderRow.js) is not in the main list, its counts or its
  // chips. It has its own small list under it for a week, so Andy can follow up with the buyer;
  // after that it shows in neither. Hidden only: nothing is deleted.
  const shop = orders.filter(o => !unfinishedCard(o));
  const filtered = shop.filter(o => (statusFilter === "all" || o.status === statusFilter) && matches(o));
  const unpaid = orders.filter(o => unfinishedThisWeek(o) && matches(o));
  // Opened from the daily email's "Open in Admin → Orders" (src/lib/adminLink.js): open, in sight.
  const [fromEmail] = useState(() => wantsOpenList("unfinished"));
  const [showUnpaid, setShowUnpaid] = useState(fromEmail);
  const unfinishedRef = useRef(null);
  useEffect(() => {
    if (!fromEmail || loading) return;
    doneOpenList();
    unfinishedRef.current?.scrollIntoView({ block: "start" });
  }, [fromEmail, loading]);
  // The coupons' state, for every unfinished checkout of the week (not only the ones the search shows).
  const unpaidIds = orders.filter(o => unfinishedThisWeek(o)).map(o => o.id).join(",");
  useEffect(() => {
    if (!showUnpaid || !unpaidIds) return;
    let live = true;
    adminAction("coupon-status", { ids: unpaidIds.split(",").map(Number) })
      .then(r => { if (live) { setCoupons(r.coupons || {}); setCouponShop({ choose: r.choose === true, percent: r.percent }); } })
      .catch(e => { console.warn("coupon status:", e?.message || e); if (live) setCouponShop(s => s || { failed: true }); });
    return () => { live = false; };
  }, [showUnpaid, unpaidIds]);
  // The shipping costs, for every paid order (paid, shipped, delivered): one request for the whole list, again when
  // that list changes or a label is bought. Kept on the screen while it is read again; said when it can't be.
  const paidIds = shop.filter(o => isPaid(o.status)).map(o => o.id).join(",");
  useEffect(() => {
    if (!ordersRead) return;
    if (!paidIds) { setCosts({}); setCostsState("ok"); return; }
    let live = true;
    adminAction("ship-costs", { ids: paidIds.split(",") })
      .then(r => { if (live) { setCosts(r?.costs && typeof r.costs === "object" ? r.costs : {}); setCostsState("ok"); } })
      .catch(e => { console.warn("shipping costs:", e?.message || e); if (live) setCostsState(s => s === "ok" ? s : "failed"); });
    return () => { live = false; };
  }, [ordersRead, paidIds, costsAgain]);
  // Carrier scans (api/_lib/shipTrack.js, Andy 2026-12-21 "303A"): a label bought here that the carrier has scanned
  // turns its order Shipped, and a delivered one Delivered, each with the collector's email, by themselves. Looked at
  // when Orders opens (the server at most every 10 minutes); anything moved, the list is read again.
  const scanKey = shop.filter(o => (o.status === "paid" || o.status === "shipped") && hasTrackingSaved(o) && !isPickup(o)).map(o => o.id).join(",");
  useEffect(() => {
    if (!ordersRead || !scanKey) return;
    let live = true;
    adminAction("ship-track")
      .then(r => { if (live && Array.isArray(r?.moved) && r.moved.length) load(); })
      .catch(e => console.warn("carrier scans:", e?.message || e));
    return () => { live = false; };
  }, [ordersRead, scanKey]);
  // "From Costa Rica", for every order that ships (all but a pickup or hand delivery): one request for the whole list,
  // again when one's status or tracking changes, or a label is bought.
  const crKey = shop.filter(o => !isPickup(o)).map(o => `${o.id}:${o.status}:${hasTrackingSaved(o) ? 1 : 0}`).join(",");
  useEffect(() => {
    if (!ordersRead) return;
    if (!crKey) { setCrs({}); setCrState("ok"); return; }
    let live = true;
    adminAction("ship-cr", { ids: crKey.split(",").map(k => k.split(":")[0]) })
      .then(r => { if (live) { setCrs(r?.cr && typeof r.cr === "object" ? r.cr : {}); setCrState("ok"); } })
      .catch(e => { console.warn("from Costa Rica:", e?.message || e); if (live) setCrState(s => s === "ok" ? s : "failed"); });
    return () => { live = false; };
  }, [ordersRead, crKey, costsAgain]);
  const statusCounts = { all:shop.length, ...Object.fromEntries(ORDER_STATUSES.map(([v]) => [v, 0])) };
  shop.forEach(o => { if (statusCounts[o.status] !== undefined) statusCounts[o.status]++; });
  // The red number on the Orders tab follows the Pending chip, at once (only once the orders were read).
  useEffect(() => { if (ordersRead) onPending?.(statusCounts.pending); }, [ordersRead, statusCounts.pending, onPending]);
  const shipOrder = shipFor == null ? null : orders.find(o => o.id === shipFor) || null;
  const sheetOrder = orders.find(panelOpen) || null;
  const money = (o) => o.amount ? `$${Number(o.amount).toLocaleString()}` : "—";
  const shortDate = (iso) => iso ? new Date(iso).toLocaleDateString("en-US",{year:"numeric",month:"short",day:"numeric"}) : "";
  // A long email may wrap, and it is easier to read broken just before the @.
  const emailText = (email) => { const s = String(email || ""), at = s.indexOf("@"); return at > 0 ? <>{s.slice(0, at)}<wbr />{s.slice(at)}</> : s; };
  // The orders' table: the main list, and the small "Didn't finish paying" list, in the same rows.
  const ordersTable = (list) => (
    <table className="crm-table crm-cards orders-table">
      <thead><tr><th>Artwork</th><th>Client</th><th>Amount</th><th>Status</th><th>Ship to</th><th>Shipping</th><th aria-label="Details and More"></th></tr></thead>
      <tbody>{list.map(o=>{
        const status = o.status || "pending";
        const name = o.client_name || clientName(o.client_email);
        const art = findArtwork(catalog, o.item_title);
        return (
        <Fragment key={o.id}>
          <tr className={`order-row${panelOpen(o) ? " is-picked" : ""}`} data-order={o.id}>
            <td data-label="Artwork" className="crm-wide o-art">
              <div className="o-art-in">
                <ArtThumb key={art?.image || ""} art={art} />
                <div className="o-art-text">
                  <div className="o-title">{o.item_title || "Untitled"}</div>
                  <div className="o-ref">{orderRef(o)}{o.invoice_token && <CopyButton text={invoiceNumber(o)} />}</div>
                </div>
              </div>
            </td>
            <td data-label="Client" className="crm-wide o-client">
              {name && <div className="o-name">{name}</div>}
              <div className="o-email">{hasEmail(o.client_email) ? emailText(o.client_email) : "No email on file"}</div>
            </td>
            <td data-label="Amount" className="o-amount">
              <div className="o-money">{money(o)}</div>
              {o.created_at && <div className="o-date">{shortDate(o.created_at)}</div>}
            </td>
            <td data-label="Status" className="o-status">
              <span className="o-pill" data-status={status}>
                <select value={status} onChange={e=>pickStatus(o,e.target.value)} aria-label="Status">
                  {statusOptions(status).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
              </span>
              {isPaid(status) && paidWords(o.paid_method) && <span className="o-paid-by">{paidWords(o.paid_method)}</span>}
              {/* Mark paid: two taps, because it emails the client a receipt. The second
                  tap says how the money came (Andy, 2026-11-17: the invoice says "Paid by ...").
                  Picking Paid in the menu above opens the same question, from any status. */}
              {!asking("paid", o.id) && canMarkPaid(o.status) && (
                <button className="tap mark-paid" onClick={()=>pickStatus(o,"paid")}>✓ Mark paid</button>
              )}
              {approvalNote(o) && <div className="o-note">{approvalNote(o)}</div>}
              {mailNote[o.id] && <div className="o-note" role="status">{mailNote[o.id]}</div>}
            </td>
            <td data-label="Ship to" className="crm-wide o-shipto-cell">{shipToCell(o)}</td>
            <td data-label="Shipping" className="crm-wide o-shipping">{nextCell(o)}</td>
            <td data-label="Actions" className="crm-wide o-actions">{actionsCell(o)}</td>
          </tr>
        </Fragment>
        );
      })}</tbody>
    </table>
  );
  return (
    <div className="crm-wrap orders-tab">
      <div className="crm-header">
        <h2 className="crm-title">Orders <span className="o-count">({shop.length})</span></h2>
        <div className="o-head-btns">
          <button className="btn-s" onClick={()=>{ setSendingInvoice(i=>!i); setAdding(false); setInvSent(""); setInvErr(""); }}
            style={{background:sendingInvoice?"#1e3a52":undefined,color:sendingInvoice?"#fff":undefined}}>
            {sendingInvoice?"Cancel":"✉ Send Invoice"}
          </button>
          <button className="btn-p" onClick={()=>{ setAdding(a=>!a); setSendingInvoice(false); setAddErr(""); }}>{adding?"Cancel":"+ Add Order"}</button>
          <PictureIntake what="order" onRead={fromPicture} />
          <TelegramDrafts what="order" onOpen={fromTelegram} />
        </div>
      </div>

      {invSent && <div className="ok-msg" style={{marginBottom:12}}>{invSent}</div>}
      {invErr && !sendingInvoice && <p role="alert" style={{color:"#c0392b",fontSize:17,lineHeight:1.5,margin:"0 0 12px",overflowWrap:"anywhere"}}>⚠ {invErr}</p>}
      {statusErr && <div className="warn-msg" role="alert" style={{marginBottom:12}}>⚠ {statusErr}</div>}

      {sendingInvoice && (
        <section className="crm-add-form o-form o-form-invoice" aria-label="Send invoice">
          <h3 className="o-form-title">Send Invoice to Client</h3>
          <p className="o-form-lede">Client receives an email with a link to the invoice. After they confirm it, the page shows the ways to pay you tick below.</p>
          <div className="crm-2col o-form-grid">

            {/* LEFT — Client */}
            <div className="o-form-col">
              <p className="o-form-sec">Client</p>
              <div className="fld">
                <label>Select Client</label>
                <select value={inv.clientMode==="new" ? "__new__" : inv.client_id}
                  onChange={e => {
                    setInvErr("");
                    if (e.target.value==="__new__") { iv("clientMode","new"); iv("client_id",""); iv("client_email",""); iv("client_name",""); }
                    else {
                      const c = pickedClient(e.target.value);
                      iv("clientMode","select"); iv("client_id",c ? String(c.id) : ""); iv("client_email",c?.email||""); iv("client_name",c?.name||"");
                    }
                  }}>
                  <option value="">— Select a client —</option>
                  {clients.map(c => <option key={c.id} value={String(c.id)}>{c.name} — {c.email || "no email"}</option>)}
                  <option value="__new__">+ New client</option>
                </select>
                {inv.clientMode!=="new" && pickedClient(inv.client_id) && !hasEmail(pickedClient(inv.client_id).email) && invErr !== NO_EMAIL_INVOICE && <p className="o-form-note" role="status">{NO_EMAIL_INVOICE}</p>}
              </div>
              {inv.clientMode==="new" && (
                <>
                  <PasteToFill onFill={fillInvoice} onClear={clearInvoicePaste} />
                  <div className="o-pair">
                    <div className={ig("newFirst")}><label>First Name *</label><input value={inv.newFirst} onChange={e=>iv("newFirst",e.target.value)} placeholder="e.g. Jane" /></div>
                    <div className={ig("newLast")}><label>Last Name</label><input value={inv.newLast} onChange={e=>iv("newLast",e.target.value)} placeholder="e.g. Smith" /></div>
                  </div>
                  <div className="o-pair">
                  <div className={ig("newEmail")}><label>Email *</label><input type="email" autoCapitalize="none" value={inv.newEmail} onChange={e=>iv("newEmail",e.target.value)} placeholder="e.g. jane@email.com" /></div>
                  <div className={ig("newPhone")}><label>Phone</label><input type="tel" value={inv.newPhone} onChange={e=>iv("newPhone",e.target.value)} placeholder="e.g. +1 305 000 0000" /></div>
                  </div>
                  {inv.newAddrOn && (
                    <>
                      <p className="o-form-sec o-form-sec-next">Shipping Address</p>
                      <div className={ig("newAddress")}><label>Street Address</label><AddressBox label="Street Address" parts={{street:inv.newAddress, city:inv.newCity, state:inv.newState, zip:inv.newZip, country:inv.newCountry}} onStreet={v=>iv("newAddress",v)} onPick={pickInvoice} placeholder="e.g. 123 Main St" /></div>
                      <div className="addr-line">
                        <div className={`${ig("newCity")} o-addr-city`}><label>City</label><input value={inv.newCity} onChange={e=>iv("newCity",e.target.value)} placeholder="e.g. Miami" /></div>
                        <div className={`${ig("newState")} o-addr-state`}><label>State</label><StatePicker value={inv.newState} country={inv.newCountry} onChange={v=>iv("newState",v)} /></div>
                      </div>
                      <div className="o-addr-row">
                        <div className={`${ig("newZip")} o-addr-zip`}><label>ZIP Code</label><input value={inv.newZip} onChange={e=>iv("newZip",e.target.value)} {...zipAt("invoice", invZipParts)} placeholder="e.g. 33101" /></div>
                        <div className={`${ig("newCountry")} o-addr-country`}><label>Country</label><input value={inv.newCountry} onChange={e=>iv("newCountry",e.target.value)} placeholder="e.g. USA" /></div>
                      </div>
                      <ZipNote parts={invZipParts} typing={zipIn === "invoice"} />
                    </>
                  )}
                </>
              )}
            </div>

            {/* RIGHT — Invoice Details */}
            <div className="o-form-col">
              <p className="o-form-sec">Invoice Details</p>
              <div className="fld">
                <label>Artwork / Item *</label>
                <select value="" onChange={e => {
                  const it = catalog.find(i => String(i.id) === e.target.value);
                  if (it) {
                    iv("item_title", it.title);
                    if (sellPrice(it) !== null) { iv("amount", String(sellPrice(it))); setInvAmountHint("e.g. 350"); }
                    else { iv("amount", ""); setInvAmountHint("REQUEST — SET PRICE HERE"); }
                  }
                }} className="o-form-catalog">
                  <option value="">— Select from catalog —</option>
                  {catalog.map(it => <option key={it.id} value={it.id}>{it.title}{sellPrice(it) === null ? " (No price set)" : ""}{it.isSold?" (Sold)":""}</option>)}
                </select>
                <input value={inv.item_title} onChange={e=>iv("item_title",e.target.value)} placeholder="Or type a custom item title" />
              </div>
              <div className="o-pair">
                <div className="fld"><label>Amount (USD) *</label><input type="number" value={inv.amount} onChange={e=>iv("amount",e.target.value)} placeholder={invAmountHint} /></div>
                <div className="fld"><label>Due Date (optional)</label><input type="date" value={inv.due_date} onChange={e=>iv("due_date",e.target.value)} /></div>
              </div>
              <div className="fld"><label>Notes (optional)</label><textarea value={inv.notes} onChange={e=>iv("notes",e.target.value)} className="o-form-notes" placeholder="Any notes visible to the client…" /></div>
              <p className="o-form-sec o-form-sec-next">Payment Options (shown after client approves)</p>
              {/* Each way: its box, its name, and a short note that goes under the name on a phone, never into a column. */}
              <div className="o-form-pays">
                {/* Zelle */}
                <div>
                  <label className="o-pay">
                    <input type="checkbox" checked={inv.pay_zelle} onChange={e=>iv("pay_zelle",e.target.checked)} />
                    <span className="o-pay-words"><span className="o-pay-name">💜 Zelle</span></span>
                  </label>
                  {inv.pay_zelle && (
                    <div className="fld" style={{marginTop:6,marginLeft:24}}>
                      <input value={inv.zelle_contact} onChange={e=>iv("zelle_contact",e.target.value)} placeholder="fonkiart@gmail.com" />
                    </div>
                  )}
                </div>
                {/* Venmo */}
                <div>
                  <label className="o-pay">
                    <input type="checkbox" checked={inv.pay_venmo} onChange={e=>iv("pay_venmo",e.target.checked)} />
                    <span className="o-pay-words"><span className="o-pay-name">🔵 Venmo</span> <span className="o-pay-what">(handle from Settings)</span></span>
                  </label>
                </div>
                {/* Cash App */}
                <div>
                  <label className="o-pay">
                    <input type="checkbox" checked={inv.pay_cashapp} onChange={e=>iv("pay_cashapp",e.target.checked)} />
                    <span className="o-pay-words"><span className="o-pay-name">💰 Cash App</span> <span className="o-pay-what">(cashtag from Settings)</span></span>
                  </label>
                </div>
                {/* PayPal: only once the shop's PayPal is saved in Settings (payPalSaved, above). */}
                {payPalSaved && (
                <div>
                  <label className="o-pay">
                    <input type="checkbox" checked={inv.pay_paypal} onChange={e=>iv("pay_paypal",e.target.checked)} />
                    <span className="o-pay-words"><span className="o-pay-name">💙 PayPal</span> <span className="o-pay-what">(email or @name from Settings)</span></span>
                  </label>
                </div>
                )}
                {!payPalSaved && <p className="o-form-note o-form-paypal-later">PayPal shows here once it is saved in Settings → PayPal.</p>}
                {/* Stripe */}
                <div>
                  <label className="o-pay">
                    <input type="checkbox" checked={inv.pay_stripe} onChange={e=>iv("pay_stripe",e.target.checked)} />
                    <span className="o-pay-words"><span className="o-pay-name">💳 Credit Card (Stripe)</span> <span className="o-pay-what">(exact amount, nothing to paste)</span></span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* The end of the form, held in sight while it is longer than the screen. While the form is open its message
              sits under Send Invoice, where the eye is (it sat above the form, out of sight). */}
          <div className="o-form-bar">
            <button className="btn-p" onClick={sendInvoice} disabled={invSending}>
              {invSending ? "Sending…" : "Send Invoice →"}
            </button>
            <button type="button" className="btn-s o-form-cancel" onClick={()=>{ setSendingInvoice(false); setInvErr(""); }}>Cancel</button>
            <p className="o-form-note">Nothing is charged automatically. Check your accounts for the money.</p>
            {invErr && <p role="alert" className="o-form-err">⚠ {invErr}</p>}
          </div>
        </section>
      )}

      {adding && (
        <section className="crm-add-form o-form" aria-label="New order">
          <h3 className="o-form-title">New Order</h3>
          <div className="crm-2col o-form-grid">

            {/* LEFT — Client: who it is for and where it goes. */}
            <div className="o-form-col">
              <p className="o-form-sec">Client</p>
              <div className="fld">
                <label>Select Client</label>
                <select value={clientMode==="manual" ? "__manual__" : selectedClient ? String(selectedClient.id) : ""}
                  onChange={e => {
                    if (e.target.value==="__pic__") { setPicAsk(true); return; }
                    clearPasted();
                    if (e.target.value==="__manual__") { setClientMode("manual"); f("client_email",""); setSelectedClient(null); setClientUpdate({}); }
                    else {
                      const c = pickedClient(e.target.value);
                      setClientMode("select"); f("client_email",c?.email||""); setSelectedClient(c); setClientUpdate({});
                    }
                  }}>
                  <option value="">— Select a client —</option>
                  {clients.map(c => <option key={c.id} value={String(c.id)}>{c.name} — {c.email || "no email"}</option>)}
                  <option value="__manual__">+ New client</option>
                  <option value="__pic__">+ New client from a picture</option>
                </select>
                {picAsk && (
                  <PictureIntake what="order" startOpen noButton onDismiss={() => setPicAsk(false)}
                    onRead={(r) => { setPicAsk(false); fromPicture(r); }} />
                )}
              </div>
              {selectedClient && missingFields.length > 0 && (
                <div className="o-form-missing">
                  <p className="o-form-missing-say">⚠ Some info is missing for this client. Fill in what you know:</p>
                  {missingFields.includes("phone") && <div className="fld"><label>Phone</label><input type="tel" value={clientUpdate.phone||""} onChange={e=>cu("phone",e.target.value)} placeholder="e.g. +1 305 000 0000" /></div>}
                  {missingFields.includes("address") && <div className="fld"><label>Street Address</label><AddressBox label="Street Address" only={["street",...["city","state","zip","country"].filter(k => missingFields.includes(k))]} parts={{street:clientUpdate.address||"", ...Object.fromEntries(["city","state","zip","country"].map(k => [k, missingFields.includes(k) ? clientUpdate[k]||"" : selectedClient[k]||""]))}} onStreet={v=>cu("address",v)} onPick={pickUpdate} placeholder="e.g. 123 Main St" /></div>}
                  {["city","state"].some(k => missingFields.includes(k)) && (
                    <div className="addr-line">
                      {missingFields.includes("city") && <div className="fld o-addr-city"><label>City</label><input value={clientUpdate.city||""} onChange={e=>cu("city",e.target.value)} placeholder="e.g. Miami" /></div>}
                      {missingFields.includes("state") && <div className="fld o-addr-state"><label>State</label><StatePicker value={clientUpdate.state||""} country={clientUpdate.country ?? selectedClient.country} onChange={v=>cu("state",v)} /></div>}
                    </div>
                  )}
                  {["zip","country"].some(k => missingFields.includes(k)) && (
                    <div className="o-addr-row">
                      {missingFields.includes("zip") && <div className="fld o-addr-zip"><label>ZIP Code</label><input value={clientUpdate.zip||""} onChange={e=>cu("zip",e.target.value)} {...zipAt("update", updateZipParts)} placeholder="e.g. 33101" /></div>}
                      {missingFields.includes("country") && <div className="fld o-addr-country"><label>Country</label><input value={clientUpdate.country||""} onChange={e=>cu("country",e.target.value)} placeholder="e.g. USA" /></div>}
                    </div>
                  )}
                  {missingFields.includes("zip") && <ZipNote parts={updateZipParts} typing={zipIn === "update"} />}
                </div>
              )}
              {clientMode==="manual" && (
                <>
                  <PasteToFill onFill={fillManual} onClear={clearPasted} given={picGiven} />
                  <div className="o-pair">
                    <div className={gf("first")}><label>First Name *</label><input value={manual.first} onChange={e=>m("first",e.target.value)} placeholder="e.g. Jane" /></div>
                    <div className={gf("last")}><label>Last Name</label><input value={manual.last} onChange={e=>m("last",e.target.value)} placeholder="e.g. Smith" /></div>
                  </div>
                  <div className="o-pair">
                    <div className={gf("email")}><label>Email</label><input type="email" autoCapitalize="none" value={manual.email} onChange={e=>m("email",e.target.value)} placeholder="e.g. jane@email.com" /></div>
                    <div className={gf("phone")}><label>Phone</label><input type="tel" value={manual.phone} onChange={e=>m("phone",e.target.value)} placeholder="e.g. +1 305 000 0000" /></div>
                  </div>
                  <p className="o-form-sec o-form-sec-next">Shipping Address</p>
                  <div className={gf("address")}><label>Street Address</label><AddressBox label="Street Address" parts={{street:manual.address, city:manual.city, state:manual.state, zip:manual.zip, country:manual.country}} onStreet={v=>m("address",v)} onPick={pickManual} placeholder="e.g. 123 Main St" /></div>
                  <div className="addr-line">
                    <div className={`${gf("city")} o-addr-city`}><label>City</label><input value={manual.city} onChange={e=>m("city",e.target.value)} placeholder="e.g. Miami" /></div>
                    <div className={`${gf("state")} o-addr-state`}><label>State</label><StatePicker value={manual.state} country={manual.country} onChange={v=>m("state",v)} /></div>
                  </div>
                  <div className="o-addr-row">
                    <div className={`${gf("zip")} o-addr-zip`}><label>ZIP Code</label><input value={manual.zip} onChange={e=>m("zip",e.target.value)} {...zipAt("new", manual)} placeholder="e.g. 33101" /></div>
                    <div className={`${gf("country")} o-addr-country`}><label>Country</label><input value={manual.country} onChange={e=>m("country",e.target.value)} placeholder="e.g. USA" /></div>
                  </div>
                  <ZipNote parts={manual} typing={zipIn === "new"} />
                </>
              )}
            </div>

            {/* RIGHT — Order Details: the piece, its price, where it stands. */}
            <div className="o-form-col">
              <p className="o-form-sec">Order Details</p>
              <div className="fld">
                <label>Artwork / Item *</label>
                <select value="" onChange={e => {
                  const it = catalog.find(i => String(i.id) === e.target.value);
                  if (it) {
                    f("item_title", it.title);
                    if (sellPrice(it) !== null) { f("amount", String(sellPrice(it))); setFormAmountHint("e.g. 350"); }
                    else { f("amount", ""); setFormAmountHint("REQUEST — SET PRICE HERE"); }
                  }
                }} className="o-form-catalog">
                  <option value="">— Select from catalog —</option>
                  {catalog.map(it => <option key={it.id} value={it.id}>{it.title}{sellPrice(it) === null ? " (No price set)" : ""}{it.isSold?" (Sold)":""}</option>)}
                </select>
                <input value={form.item_title} onChange={e=>f("item_title",e.target.value)} placeholder="Or type a custom item title" />
              </div>
              <div className="o-pair">
                <div className="fld"><label>Amount (USD) *</label><input type="number" value={form.amount} onChange={e=>f("amount",e.target.value)} placeholder={formAmountHint} /></div>
                <div className="fld"><label>Status</label>
                  <select value={form.status} onChange={e=>pickNewOrderStatus(e.target.value)}>
                    {ORDER_STATUSES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                  </select>
                </div>
              </div>
              {asking("paid", NEW_ORDER) && (
                <div className="fld">{paidByAsk(null, method => { setForm(fm => ({...fm, status:"paid", paid_method:method})); setAsk(null); })}</div>
              )}
              {!asking("paid", NEW_ORDER) && form.status === "paid" && paidWords(form.paid_method) && (
                <p className="o-paid-said" role="status">{paidWords(form.paid_method)}{" "}
                  <button type="button" className="tap o-link" onClick={() => pickNewOrderStatus("paid")}>Change</button>
                </p>
              )}
              <div className="fld"><label>Notes</label><textarea className="o-form-notes" value={form.notes} onChange={e=>f("notes",e.target.value)} placeholder="Any notes about this order…" /></div>
            </div>
          </div>

          {/* The end of the form, held in sight while it is longer than the screen. */}
          <div className="o-form-bar">
            <button className="btn-p" onClick={save} disabled={addBusy}>{addBusy ? "Saving…" : "Save Order"}</button>
            <button type="button" className="btn-s o-form-cancel" onClick={()=>{ setAdding(false); setAddErr(""); clearPasted(); }}>Cancel</button>
            {addErr && <p role="alert" className="o-form-err">⚠ {addErr}</p>}
          </div>
        </section>
      )}
      {/* Under the forms, so + Add Order and Send Invoice open right under their buttons. */}
      {ordersRead && <ShippingSoFar orders={shop} costs={costs} state={costsState} crs={crs} crState={crState} />}
      <div className="o-toolbar">
        <input className="crm-search" type="search" aria-label="Search orders" placeholder="Search by name, email or artwork…" value={search} onChange={e=>setSearch(e.target.value)} />
        <div className="o-chips">
          {[["all","All"], ...ORDER_STATUSES].map(([val,label])=>(
            <button key={val} className="tap o-chip" aria-pressed={statusFilter===val} onClick={()=>setStatusFilter(val)}>
              {label}<span className="o-chip-n">{statusCounts[val] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>
      {loadErr && <p role="alert" style={{color:"#c0392b",fontSize:16,lineHeight:1.5,margin:"0 0 12px"}}>⚠ {loadErr} <button className="btn-s" style={{marginLeft:8}} onClick={()=>{ setLoading(true); load(); }}>Try again</button></p>}
      {loading ? <p className="crm-empty">Loading…</p>
        : !ordersRead ? null
        : filtered.length===0 ? <p className="crm-empty">No orders match this filter.</p>
        : ordersTable(filtered)}
      {!loading && unpaid.length > 0 && (statusFilter === "all" || statusFilter === "pending") && (
        <section className="o-unfinished" aria-label="Didn't finish paying" ref={unfinishedRef}>
          <button className="tap o-unfinished-head" aria-expanded={showUnpaid} onClick={() => setShowUnpaid(v => !v)}>
            <span className="o-unfinished-title">Didn't finish paying</span>
            <span className="o-chip-n">{unpaid.length}</span>
            <span className="o-unfinished-arrow" aria-hidden="true">{showUnpaid ? "▴" : "▾"}</span>
          </button>
          <p className="o-unfinished-note">Started paying by card, Klarna or bank transfer and never finished. Each one shows here for a week, then is hidden. Nothing is deleted.</p>
          {showUnpaid && ordersTable(unpaid)}
        </section>
      )}
      <CartsLeft search={search} show={!loading && (statusFilter === "all" || statusFilter === "pending")} percent={data?.settings?.couponDiscount ?? 15} />
      {sheetOrder && (
        <OrderDialog key={sheetOrder.id} order={sheetOrder} art={findArtwork(catalog, sheetOrder.item_title)} title={sheetTitle(sheetOrder)}
          who={sheetOrder.client_name || clientName(sheetOrder.client_email) || sheetOrder.client_email}
          where={hasShipAddress(sheetOrder) ? shipShort(sheetOrder) : ""} onClose={()=>closeSheet(sheetOrder)}>
          {panel(sheetOrder)}
        </OrderDialog>
      )}
      {shipOrder && (
        <ShipAddressDialog key={shipOrder.id} order={shipOrder} art={findArtwork(catalog, shipOrder.item_title)}
          prefill={shipPrefill(shipOrder, { client: clientOf(shipOrder), orders })} clientName={clientLabel(shipOrder)}
          busy={!!trackBusy[shipOrder.id]} onSave={fields => saveShipTo(shipOrder, fields, "✓ Address saved.")} onClose={closeShip} />
      )}
    </div>
  );
}
