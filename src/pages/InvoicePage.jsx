import { useState, useEffect, useEffectEvent, useRef } from "react";
import { SHOP_EMAIL } from "../lib/shopEmail";
import { SALES_FINAL, DAMAGED, shipFreeLine } from "../lib/salesTerms";
import { storeCall } from "../lib/store";
import { canApprove, paymentOptions, findArtwork, readInvoiceParams, paidCongrats, paidByLabel, BANK_CLEARING } from "../lib/invoiceView";
import { isPaid, PROCESSING } from "../lib/orderStatus";
import { orderTracking, orderTrackingLink, carrierLabel, isPickup, PICKUP_LABEL } from "../lib/tracking";
import { SHIP_FIELDS, SHIP_AUTOFILL, hasShipAddress, shipLines, shipForm, shipFields } from "../lib/shipAddress";
import LoadAgain from "../components/LoadAgain";
import Pic from "../components/Pic";
import Shine from "../components/Shine";
import StarFall from "../components/StarFall";
import CopyButton from "../components/CopyButton";
import Handle from "../components/Handle";
import CardCheckout from "../components/CardCheckout";
import PayRows from "../components/PayRows";
import AddressBox, { ZipNote, zipKeys, zipNote, ZIP_HELD } from "../components/AddressBox";
import { invoiceNumber } from "../lib/invoiceNumber";
import { stripeJsReady } from "../lib/stripeJs";
import { CARD_FORM_DOWN } from "../lib/cartOrder";
import { payTries } from "../lib/payTries";
import { holdBack } from "../lib/backInside";
import { payRows, isStripe, serverWays } from "../lib/payWays";

// The shipping address fields that take a whole line of the form.
const SHIP_WIDE = new Set(["ship_name", "ship_address", "ship_phone"]);

// The card page this tab opened last for this invoice (card-checkout's `last`), kept for THIS tab
// (sessionStorage), so a reload still names it: the server then closes it before it makes a new
// one, or records it if it was paid after all. Storage blocked: this visit only.
const lastKey = (token) => `fonkiart-invoice-card:${token}`;
const readLast = (token) => { try { return sessionStorage.getItem(lastKey(token)) || null; } catch { return null; } };
const keepLast = (token, id) => {
  try { if (id) sessionStorage.setItem(lastKey(token), id); else sessionStorage.removeItem(lastKey(token)); } catch { /* blocked */ }
};
// Card payment answered, but not with the form: what the page says (the server's 409 words are
// the client's to read; anything else, this).
const CARD_LATER = "Card payment isn't working right now. Please try again in a moment, or choose another way to pay.";

// shopView: opened from the admin's "Open" button (?view=shop). The customer's page,
// read-only: no Approve button, so the shop can look without approving anything.
// embedded: shown inside the full site (App.jsx), with its menu, top bar and footer.
export default function InvoicePage({ token, shopView = false, embedded = false, artworks = [] }) {
  const [order, setOrder] = useState(null);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [unread, setUnread] = useState(false); // out of reach: said so, never "invalid or expired"
  const [asked, setAsked] = useState(0); // Try Again, tapped
  const [approved, setApproved] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approveFailed, setApproveFailed] = useState(false);
  const [cardReady, setCardReady] = useState(false);
  const [paying, setPaying] = useState(false);
  const [cardCheckFailed, setCardCheckFailed] = useState(false);
  // Pay by card, INSIDE this page (Andy, 2026-11-18: "i don't want to be making the user jump to
  // stripe then back"): pay, the card form's page while it is open (card-checkout's answer);
  // cardCheck, what was heard after paying in it ("checking", "unpaid", "error"); calm, the calm
  // word when the form can't open, with Try Again (retry); cardMsg, the server's own word (409).
  const [pay, setPay] = useState(null);
  const [cardCheck, setCardCheck] = useState(null);
  const [calm, setCalm] = useState("");
  const [retry, setRetry] = useState(false);
  const [cardMsg, setCardMsg] = useState("");
  // One try to pay at a time, so a double tap (or Check Again, twice) asks once. Another way chosen
  // while the form is still opening leaves it (src/lib/payTries.js): no form opens over that choice.
  const [tries] = useState(payTries);
  const lastPage = useRef(null);
  const cardTop = useRef(null);
  const waysTop = useRef(null);
  // The way to pay the client tapped (the rows, src/components/PayRows.jsx), and which of Stripe's
  // ways the server can open right now (op "card-setup", src/lib/payWays.js): null until it says,
  // or when it says nothing (an older server), and then cards and Klarna.
  const [payWay, setPayWay] = useState(null);
  const [ways, setWays] = useState(null);
  // The shipping address form (null while closed), whether it is saving, and what the last save said.
  const [shipDraft, setShipDraft] = useState(null);
  const [shipSaving, setShipSaving] = useState(false);
  const [shipMsg, setShipMsg] = useState(null);
  // Set the moment Save is tapped, so a double tap saves once.
  const shipBusy = useRef(false);
  // A US ZIP that is not five numbers (zipNote, src/lib/addressMatch.js; the rule Admin's forms use): one calm line just
  // under the ZIP box once the collector has left it (ZipNote, AddressBox.jsx), and Save address waits, with one calm line
  // beside it, until the ZIP is right. Costa Rica's, the UK's and every other country's postal code is its own.
  const [zipTyping, setZipTyping] = useState(false);
  const [zipHeld, setZipHeld] = useState(false); // Save address was tapped with that ZIP
  // Phone: the order's strip at the top, opened to show the whole picture (a computer always shows it).
  const [artTap, setArtTap] = useState(null); // the art's strip on a phone, tapped open or shut

  useEffect(() => {
    const load = async () => {
      try {
        // Back from paying by card: Stripe added &card=<payment page id>. The server asks
        // Stripe itself whether it was paid before marking the order Paid.
        const { card } = readInvoiceParams(window.location.search);
        if (card && !shopView) {
          try {
            await storeCall("card-paid", { token, session: card });
          } catch (e) { console.warn("Card check:", e); setCardCheckFailed(true); }
          // Drop &card= from the address, so a reload doesn't ask again.
          const u = new URL(window.location.href);
          u.searchParams.delete("card");
          window.history.replaceState(window.history.state, "", u.toString());
        }
        const r = await storeCall("invoice", { token });
        setOrder(r.order);
        setApproved(!!r.order.invoice_approved);
        setSettings(r.settings || {});
        setCardReady(r.cardReady === true);
        setUnread(false);
      } catch (e) {
        // Only the shop's own word makes the link a bad one.
        if (e.status === 404 || e.status === 400) setNotFound(true);
        else { console.warn("Invoice:", e); setUnread(true); }
      }
      finally { setLoading(false); }
    };
    load();
  }, [token, shopView, asked]);
  // Asked once card payments are on for this invoice's shop: which of Stripe's ways it can open.
  useEffect(() => {
    if (!cardReady) return undefined;
    let gone = false;
    storeCall("card-setup").then((r) => { const can = serverWays(r); if (!gone && can) setWays(can); }).catch(e => console.warn("Card setup:", e));
    return () => { gone = true; };
  }, [cardReady]);

  // Paid: the paid invoice is its own thank-you, shown from its TOP. The server's own copy of the
  // order when it answers (it knows how it was paid); if not, Paid as the server just said.
  // method: "card" when it was paid in the card form.
  const paidNow = async (method) => {
    lastPage.current = null;
    keepLast(token, null);
    let fresh = null;
    try { fresh = (await storeCall("invoice", { token }))?.order || null; } catch { /* Paid all the same */ }
    setOrder(o => (fresh && isPaid(fresh.status) ? fresh : { ...o, status: "paid", paid_method: method || o.paid_method }));
    setPay(null); setCardCheck(null); setCalm(""); setRetry(false); setCardMsg("");
    requestAnimationFrame(() => cardTop.current?.scrollIntoView({ block: "start" }));
  };
  // A bank payment made (in the form, or already, in another tab), still clearing: the invoice
  // says "Payment processing" (BANK_CLEARING) in place of its ways to pay, from its TOP. The
  // server's own copy of the order when it answers; if not, as the server just said. The page it
  // was paid on stays named (lastPage): should that payment fail, the server asks Stripe about it.
  const clearingNow = async () => {
    let fresh = null;
    try { fresh = (await storeCall("invoice", { token }))?.order || null; } catch { /* clearing all the same */ }
    setOrder(o => (fresh && (fresh.status === PROCESSING || isPaid(fresh.status)) ? fresh : { ...o, status: PROCESSING }));
    setPay(null); setCardCheck(null); setCalm(""); setRetry(false); setCardMsg("");
    requestAnimationFrame(() => cardTop.current?.scrollIntoView({ block: "start" }));
  };

  // "Pay by card": Stripe's card form, with this invoice's exact amount, opens RIGHT HERE in place
  // of the ways to pay, or not at all: the client is never sent to Stripe's own page. Stripe.js
  // comes first (src/lib/stripeJs.js); if it can't load, or the server can't offer the form
  // (409 CARD_FORM_DOWN), the calm word, with Try Again and the other ways to pay above. The card
  // page this tab opened before goes with it (last), so only one page can ever take the money.
  // way: the row tapped, "card", "klarna" or "bank" (the server is told which).
  const handleCard = (way = "card") => {
    if (shopView) return;
    tries.start(async (mine) => {
      setPaying(true); setCalm(""); setRetry(false); setCardMsg("");
      try {
        const ready = await stripeJsReady();
        if (mine.left) return; // another way chosen while Stripe.js loaded: nothing asked
        if (!ready) { setRetry(true); setCalm(CARD_FORM_DOWN); return; }
        await tries.behind(); // one left is still being answered: its page is the one to name (last)
        if (mine.left) return;
        mine.asked = true;
        const last = lastPage.current || readLast(token);
        const r = await storeCall("card-checkout", { token, embedded: true, way, ...(last ? { last } : {}) });
        if (r?.paid) { await paidNow(null); return; }
        if (r?.processing) { await clearingNow(); return; }
        if (r?.clientSecret) { lastPage.current = r.session; keepLast(token, r.session); }
        if (mine.left) return; // another way chosen meanwhile: the page is named, no form opens
        if (!r?.clientSecret) { setRetry(true); setCalm(CARD_FORM_DOWN); return; }
        setCardCheck(null);
        setPay(r);
      } catch (e) {
        console.warn("Card payment:", e);
        if (mine.left) return;
        if (e.status === 409 && e.message !== CARD_FORM_DOWN) setCardMsg(e.message);
        else { setRetry(true); setCalm(e.status === 409 ? CARD_FORM_DOWN : CARD_LATER); }
      }
    }, () => setPaying(false));
  };
  // Paid in the form, and the client never left: the server asks Stripe itself (card-paid). Paid:
  // the paid invoice. Not yet, or out of reach: a calm word and Check Again, asked once a tap.
  const cardComplete = (page) => tries.start(async () => {
    setCardCheck("checking");
    try {
      const r = await storeCall("card-paid", { token, session: page.session });
      if (r?.paid) { await paidNow("card"); return; }
      if (r?.processing) { await clearingNow(); return; }
      setCardCheck("unpaid");
    } catch (e) {
      console.warn("Card check:", e);
      setCardCheck("error");
    }
  });
  // Stripe.js wouldn't open the form: the calm word; Try Again asks for a new one.
  const cardFormFailed = () => { setPay(null); setRetry(true); setCalm(CARD_FORM_DOWN); };
  // "Choose another way to pay" (WayBack.jsx), and the browser's (or the phone's) own Back while the
  // form is open (src/lib/backInside.js): back to the invoice's ways to pay. Paid in the form and
  // being confirmed: Back waits; not confirmed yet (Check Again): Back leaves the page, as anywhere.
  const leaveForm = () => { setPay(null); setCardCheck(null); };
  const stepBack = useEffectEvent(() => {
    if (cardCheck === "checking") return true;
    if (cardCheck) window.history.back(); else leaveForm();
    return false;
  });
  const formOpen = !!pay;
  useEffect(() => (formOpen ? holdBack(() => stepBack()) : undefined), [formOpen]);

  const handleApprove = async () => {
    if (!order || !canApprove({ approved, shopView })) return;
    setApproving(true);
    setApproveFailed(false);
    try {
      await storeCall("invoice-approve", { token });
      setApproved(true);
    } catch(e) { console.warn("Approve error:", e); setApproveFailed(true); }
    finally { setApproving(false); }
  };

  // Shipping address (Andy, 2026-11-17: "also make sure in the admin and for the user can add the
  // shipping address !"): the client adds or changes it here, before or after paying, until the
  // order has gone out. The server checks the link and every field (op "ship-address").
  // The form's ZIP, with the country and state it is read by.
  const shipZip = (f) => ({ zip: f?.ship_zip, country: f?.ship_country, state: f?.ship_state });
  const openShip = () => { setShipDraft(shipForm(order)); setShipMsg(null); setZipHeld(false); };
  const saveShip = async () => {
    if (shopView || shipBusy.current || !shipDraft) return;
    const { fields, problem } = shipFields(shipDraft);
    if (problem) { setShipMsg({ ok: false, text: problem }); setZipHeld(false); return; }
    if (zipNote(shipZip(fields))) { setShipMsg(null); setZipHeld(true); return; }
    setZipHeld(false);
    shipBusy.current = true;
    setShipSaving(true);
    setShipMsg(null);
    try {
      const r = await storeCall("ship-address", { token, address: fields });
      setOrder(o => ({ ...o, ...(r?.address || fields) }));
      setShipDraft(null);
      setShipMsg({ ok: true, text: "✓ Saved. Thank you!" });
    } catch (e) {
      console.warn("Shipping address:", e);
      const said = e?.message && !/^Store \d+$/.test(e.message) ? e.message : "";
      setShipMsg({ ok: false, text: said || "Your address could not be saved. Please try again." });
    } finally { shipBusy.current = false; setShipSaving(false); }
  };

  // inv-shell: the box the page measures to choose one column or two sides (index.css).
  const shell = (content) => <div className={embedded ? "inv-embed inv-shell" : "invoice-page inv-shell"}>{content}</div>;

  if (loading) return shell(<p style={{color:"var(--muted)",fontFamily:"'Cormorant Garamond',serif",fontSize:20}}>Loading…</p>);

  if (unread && !order) return shell(
    <div className="invoice-card">
      <LoadAgain what="your invoice" onAgain={() => { setLoading(true); setAsked(n => n + 1); }} />
    </div>
  );
  if (notFound) return shell(
    <div className="invoice-card" style={{textAlign:"center"}}>
      <div className="invoice-logo"><div className="invoice-logo-dot"/>Fonkiart</div>
      <p style={{marginTop:24,color:"var(--muted)",fontSize:"calc(var(--inv-text) + 1px)"}}>This invoice link is invalid or has expired.</p>
    </div>
  );

  const { zelle: payZelle, venmo: payVenmo, cashApp: payCashApp, paypal: payPayPal, card: payCard, any: hasAnyPayment } = paymentOptions(order, settings, { cardReady });
  const paid = isPaid(order.status);
  // Paid by bank (ACH), not cleared yet: "Payment processing" in place of the ways to pay.
  const clearing = order.status === PROCESSING;
  const congrats = paidCongrats(order.status);
  // Paid, so it's theirs: the whole picture is open from the start (a phone's strip can still shut it).
  const artOpen = artTap ?? !!congrats;
  const setArtOpen = (next) => setArtTap(next(artOpen));
  // Gone out by pickup / hand delivery (Andy, 2026-11-17): no tracking link; the page says so,
  // and a Shipped one says it is ready, like its email (src/lib/adminEmails.js).
  const pickup = (order.status === "shipped" || order.status === "delivered") && isPickup(order);
  // Under the total: the shop pays to send the piece (Andy, 2026-12-14: "for now we pay shipping ... first free for the
  // client"), the invoice email's own line and rule (src/lib/salesTerms.js shipFreeLine); "" on a pickup or hand delivery.
  const shipLine = shipFreeLine(isPickup(order));
  // Paid, not shipped yet (Andy, 2026-11-17: "also we will be sending you a tracking number
  // or delivery updates if a shipping is needed !").
  const paidNote = order.status === "delivered" ? "Your order was delivered."
    : order.status === "shipped" ? (pickup ? "Your order is ready, and Fonkiart will arrange the pickup or hand delivery with you." : "Your order has shipped.")
    : "We will be sending you a tracking number or delivery updates if shipping is needed.";
  // Andy, 2026-11-17: "should say Thank you for your payment ! then under Paid by ... and the
  // method used". null (an older order, or "other"): just "Paid ✓".
  const paidBy = paidByLabel(order.paid_method);
  // Shipped or Delivered with tracking saved in the admin: "Track your package" (Andy, 2026-11-17:
  // "a live link to track the order"). The link is only ever https:// (src/lib/tracking.js).
  const trackHref = order.status === "shipped" || order.status === "delivered" ? orderTrackingLink(order) : null;
  const { carrier: trackCarrier, number: trackNumber } = orderTracking(order);
  const amountText = `$${Number(order.amount).toLocaleString()}`;
  const firstName = order.client_name ? order.client_name.split(" ")[0] : "there";
  const invNum  = invoiceNumber(order);
  const art     = findArtwork(artworks, order.item_title);
  // The pay choices: a row for each way this invoice offers (one alone is chosen already). Under the
  // chosen row: where to send it and what to write in the memo or note, or Stripe's button.
  const payChoices = payRows({ zelle: !!payZelle, venmo: !!payVenmo, cashApp: !!payCashApp, paypal: !!payPayPal, card: payCard, ways });
  const chosenWay = payChoices.length === 1 ? payChoices[0].id : payChoices.some(w => w.id === payWay) ? payWay : null;
  const chooseWay = (id) => {
    tries.leave(); setPaying(false); // the form still opening for another way opens no more
    setPayWay(id); setCalm(""); setRetry(false); setCardMsg("");
    if (isStripe(id) && !shopView) stripeJsReady(); // the form opens sooner when tapped
  };
  // how: one line on how to send it, where the app asks (PayPal: "Goods and services"). The name to send
  // to wraps only where it naturally parts (Handle.jsx), with a quiet "Copy" beside it, as in the checkout.
  const sendTo = (value, where, how) => (
    <>
      <div className="pay-to"><div className="invoice-pay-value"><Handle text={value} /></div><CopyButton text={value} label={`Copy ${value}`} word /></div>
      {how && <p className="pay-row-note">{how}</p>}
      <p className="pay-row-note">Include "{order.item_title}" or <span style={{whiteSpace:"nowrap"}}>"{invNum}"</span> in the {where}.</p>
      <CopyButton text={invNum} size={13} caption="Tap here to copy to your clipboard" />
    </>
  );
  const stripeGo = { card: `Pay ${amountText} by card →`, klarna: `Pay ${amountText} with Klarna →`, bank: `Pay ${amountText} by bank transfer →` };
  const payDetail = (id) => id === "zelle" ? sendTo(payZelle, "memo")
    : id === "venmo" ? sendTo(payVenmo, "note")
    : id === "cashapp" ? sendTo(payCashApp, "note")
    : id === "paypal" ? sendTo(payPayPal, "note", <>Send it as <strong>Goods and services</strong>, for PayPal&apos;s Purchase Protection.</>)
    // The server's own word (a 409): Klarna or a bank payment Stripe won't open for this invoice
    // ("... isn't available for this amount. Please choose another way."), or why it can't be paid
    // by card here. Said calmly under the row, in place of its button: no Try Again, which would
    // only be refused again. Another row, or this one tapped again, starts afresh (chooseWay).
    : cardMsg ? <p className="pay-calm" role="status">{cardMsg}</p>
    : (
      <>
        {calm && <p className="pay-calm" role="status">{calm}</p>}
        <button type="button" className="tap confirm-btn pay-row-go" onClick={() => handleCard(id)} disabled={paying || shopView}>
          {paying ? (id === "card" ? "Opening the secure card form…" : "Opening the secure payment form…") : retry ? "Try Again" : stripeGo[id]}
        </button>
        <p className="pay-row-note">Secure {id === "card" ? "card" : "payment"} form by Stripe, right here on this page. The amount is already filled in.</p>
        {retry && !paying && (payZelle || payVenmo || payCashApp || payPayPal) && (
          <button type="button" className="tap pay-other" onClick={() => waysTop.current?.scrollIntoView({ block: "start", behavior: "smooth" })}>Choose Another Way to Pay&nbsp;↑</button>
        )}
      </>
    );
  const clientRow = order.client_name && (
    <div className="invoice-row">
      <span className="invoice-label">Client</span>
      <span className="invoice-value">{order.client_name}</span>
    </div>
  );
  // Label left, notes right.
  const notesRow = order.notes && (
    <div className="invoice-row" style={{alignItems:"flex-start"}}>
      <span className="invoice-label">Notes</span>
      <span className="invoice-value" style={{fontSize:"var(--inv-text)",lineHeight:1.6,whiteSpace:"pre-wrap",maxWidth:"60%",textAlign:"right"}}>{order.notes}</span>
    </div>
  );
  const itemRow = (
    <div className="invoice-row">
      <span className="invoice-label">Artwork / Item</span>
      <span className="invoice-value">{order.item_title}</span>
    </div>
  );
  // Clearing: neither paid nor due (as PaidThanks says it for the Cart).
  const totalLabel = clearing ? "Total" : paid ? "Total Paid" : "Total Due";
  // The order in one strip (the phone's top line): the piece, its title and the total. With a
  // picture it is a button that opens the whole picture under it.
  const stripText = (
    <span className="inv-strip-text">
      <span className="invoice-label">Artwork / Item</span>
      <span className="inv-strip-title">{order.item_title}</span>
      <span className="inv-strip-total"><span className="invoice-label">{totalLabel}</span> <span className="inv-strip-money">{amountText}</span>
        {shipLine && <span className="inv-strip-ship">{shipLine}</span>}</span>
    </span>
  );
  const shipGone = order.status === "shipped" || order.status === "delivered";
  const shipSaved = hasShipAddress(order);
  const invDate = order.created_at ? new Date(order.created_at).toLocaleDateString("en-US",{year:"numeric",month:"long",day:"numeric"}) : "";
  const dueDate = order.due_date ? new Date(order.due_date + "T00:00:00").toLocaleDateString("en-US",{year:"numeric",month:"long",day:"numeric"}) : null;

  return shell(
    <div className="invoice-card inv-counter" ref={cardTop}>
      {shopView && (
        <p style={{fontSize:"var(--inv-small)",lineHeight:1.5,color:"#7a5b14",background:"#fff",border:"1px solid #e8d5a0",padding:"7px 14px",marginBottom:18,textAlign:"center"}}>
          Shop view, read-only. This is the page the customer sees; the Confirm order button is hidden here.
        </p>
      )}
      <div className="invoice-header">
        <div className="invoice-logo"><div className="invoice-logo-dot"/>Fonkiart</div>
        <div className="invoice-tagline">Original Art &amp; Fine Art Prints</div>
        {congrats && <StarFall />}
        {congrats && (
          <div className="inv-congrats">
            <div className="inv-congrats-rule" aria-hidden="true"><div className="invoice-logo-dot"/></div>
            <p className="inv-congrats-title">{congrats.title}</p>
            <p className="inv-congrats-sub">{congrats.sub}</p>
          </div>
        )}
      </div>

      {/* Like a shop counter (Andy, 2026-11-20: "that page still looks vertical in a computer ...
          in a phone needs to be crisp but in a computer there's a lot of unused space"). On a
          computer, two sides: the art on the left (its picture, title and total), kept in view
          while the steps on the right scroll (details, how to pay, the card form, beside the art).
          On a phone, one column: the order as one strip at the top (tap it for the whole
          picture), then the steps. index.css, "the invoice as a shop counter". */}
      <div className="inv-sides">
      <aside className={`inv-side-art${artOpen ? " is-open" : ""}`} aria-label="Your order">
        {art ? (
          <button type="button" className="tap inv-strip" aria-expanded={artOpen} aria-controls="inv-side-pic" onClick={() => setArtOpen(o => !o)}>
            <Shine className="inv-strip-frame" stars={3}><Pic src={art.image} w={320} alt="" className="inv-strip-pic" /></Shine>
            {stripText}
            <span className="inv-strip-hint" aria-hidden="true">{artOpen ? "Hide ▴" : "View ▾"}</span>
          </button>
        ) : (
          <div className="inv-strip">{stripText}</div>
        )}
        {art && (
          <figure className="inv-side-pic" id="inv-side-pic">
            <Shine stars={8}><Pic src={art.image} w={1080} alt={art.title} loading="lazy" /></Shine>
          </figure>
        )}
        <div className="inv-side-cap">
          {itemRow}
          <div className="invoice-total">
            <span className="invoice-label">{totalLabel}</span>
            <span className="invoice-value">${Number(order.amount).toLocaleString()}</span>
          </div>
          {/* The shop pays to send the piece (Andy, 2026-12-14: "for now we pay shipping ... first free for the client"),
              so the collector reads it under the total. Not on a pickup or hand delivery: nothing ships. */}
          {shipLine && <p className="invoice-ship-free">{shipLine}</p>}
        </div>
      </aside>
      <div className="inv-side-steps">

      {/* Number left, dates right; on a phone the dates go under the number (index.css). */}
      <div className="inv-num-row">
        <div>
          <div style={{fontSize:"var(--inv-small)",letterSpacing:".14em",textTransform:"uppercase",color:"var(--muted)",marginBottom:3}}>Invoice</div>
          <div style={{display:"flex",alignItems:"center",gap:6,fontFamily:"monospace",fontSize:"clamp(16px,4.2vw,18px)",fontWeight:600,color:"var(--ink)",letterSpacing:".04em",whiteSpace:"nowrap"}}>{invNum}<CopyButton text={invNum} /></div>
        </div>
        <div className="inv-num-dates">
          {invDate && <div style={{fontSize:"var(--inv-small)",color:"var(--muted)"}}>Date: {invDate}</div>}
          <div style={{fontSize:"var(--inv-small)",color:dueDate?"var(--ink)":"var(--muted)",marginTop:2,fontWeight:dueDate?500:400}}>
            {dueDate ? `Due: ${dueDate}` : "Payment due upon receipt"}
          </div>
        </div>
      </div>

      {/* Ask for the click only while the Confirm order button is on the page: a paid or
          already-confirmed invoice has no such button (seen 2026-11-17 on a paid invoice). */}
      <p style={{fontSize:"var(--inv-text)",color:"var(--muted)",lineHeight:1.6,marginBottom:16}}>Hi {firstName}, here is your invoice from Fonkiart.{!paid && !approved && <> Please review the details and click <em>Confirm order</em> when you&apos;re ready.</>}</p>

      {/* The piece, its title and the total are on the art's side; the client and the notes here. */}
      {clientRow}{notesRow}

      {/* Paid: never ask for money again (Andy, 2026-11-17: a paid, shipped order's link
          still said "not paid yet, please send"). */}
      {paid ? (
        <div className="invoice-approved-banner">
          <p style={{fontFamily:"'Cormorant Garamond',serif",fontSize:29,fontWeight:600,color:"var(--ok)",marginBottom:6,textWrap:"balance"}}>Thank you for your payment!</p>
          <p style={{fontSize:"var(--inv-text)",fontWeight:600,color:"var(--ok)",marginBottom:6}}>{paidBy ? `Paid by ${paidBy} ✓` : "Paid ✓"}</p>
          <p style={{fontSize:"var(--inv-text)",color:"var(--ok)",lineHeight:1.6}}>{paidNote}</p>
          {trackHref && (
            <div style={{marginTop:16}}>
              <a className="tap" href={trackHref} target="_blank" rel="noopener noreferrer"
                style={{display:"inline-block",background:"var(--ok)",color:"#fff",padding:"12px 28px",fontSize:"var(--inv-text)",letterSpacing:".08em",fontFamily:"'DM Sans',sans-serif",textDecoration:"none"}}>
                Track your package →
              </a>
              {trackCarrier !== "other" && trackNumber && (
                <p style={{fontSize:"var(--inv-small)",color:"var(--ok)",lineHeight:1.6,marginTop:8,overflowWrap:"anywhere"}}>{carrierLabel(trackCarrier)} tracking number: {trackNumber}</p>
              )}
            </div>
          )}
          {pickup && <p style={{fontSize:"var(--inv-text)",fontWeight:600,color:"var(--ok)",marginTop:14}}>{PICKUP_LABEL}</p>}
        </div>
      ) : clearing ? (
        // A bank payment made, still clearing: never asked for money again, nor offered another
        // way to pay; the same words as the Cart's thank-you (src/lib/invoiceView.js BANK_CLEARING).
        <div className="invoice-approved-banner">
          <p style={{fontFamily:"'Cormorant Garamond',serif",fontSize:29,fontWeight:600,color:"var(--ok)",marginBottom:6,textWrap:"balance"}}>{BANK_CLEARING.title}</p>
          <p style={{fontSize:"var(--inv-text)",color:"var(--ok)",lineHeight:1.6}}>{BANK_CLEARING.note}</p>
        </div>
      ) : approved ? (<>
        <div className="invoice-approved-banner">
          <p style={{fontFamily:"'Cormorant Garamond',serif",fontSize:29,fontWeight:600,color:"var(--ok)",marginBottom:8,textWrap:"balance"}}>Order Confirmed ✓</p>
          {/* Before any money moves (Andy, 2026-12-02: "all sales are final", and his words for a damaged
              piece, src/lib/salesTerms.js): over the ways to pay, and over Stripe's form once it opens in
              their place, in the banner's own words; the first sentence its own line, a little heavier. */}
          <p className="inv-terms" style={{fontSize:"var(--inv-text)",color:"var(--ok)",lineHeight:1.6,marginBottom:12}}>
            <strong style={{display:"block",fontWeight:500}}>{SALES_FINAL}</strong>{" "}{DAMAGED}
          </p>
          <p style={{fontSize:"var(--inv-text)",color:"var(--ok)",lineHeight:1.6,marginBottom:hasAnyPayment&&!pay?20:0}}>
            {pay ? `Your order is confirmed. Pay ${amountText} by card, right here.`
              : hasAnyPayment
              ? `Your order is confirmed. It is not paid yet. Please send ${amountText} using one of these:`
              : "Your order is confirmed. It is not paid yet. Fonkiart will email you how to pay."}
          </p>
          {cardCheckFailed && (
            <p role="status" style={{fontSize:"var(--inv-text)",color:"#7a5b14",background:"#fff",border:"1px solid #e8d5a0",padding:"10px 14px",lineHeight:1.6,marginBottom:16}}>
              We couldn't confirm your card payment just now. If you paid, Stripe emails you a receipt and Fonkiart will mark it paid.
            </p>
          )}
          {/* The card form, while open, takes the place of this list (below the banner). */}
          {hasAnyPayment && !pay && (
            <div ref={waysTop} style={{borderTop:"1px solid var(--ok-line)",paddingTop:20}}>
              <p style={{fontSize:"var(--inv-small)",letterSpacing:".12em",textTransform:"uppercase",color:"var(--ok)",marginBottom:14}}>Send Payment To</p>
              {/* The ways to pay as rows, the same as the Cart's checkout (src/components/PayRows.jsx).
                  Tapped, a row opens right under it: where to send it (Zelle, Venmo, Cash App, PayPal), or the
                  button that opens Stripe's form right here on this page, with the exact amount (Card,
                  Klarna, a bank transfer: only the ways the server can open now, src/lib/payWays.js). */}
              <PayRows rows={payChoices} value={chosenWay} onChoose={chooseWay} detail={payDetail} />
            </div>
          )}
        </div>
        {/* Pay by card: Stripe's form, in place of the ways to pay (src/components/CardCheckout.jsx),
            beside the art on a computer. The art's side already shows the piece, so the panel does not
            show its picture again (index.css). "← Choose another way to pay" brings them back. */}
        {pay && (
          <div className="inv-card-panel">
            <CardCheckout pay={pay} artworks={artworks} noun="invoice" totalLabel="Total Due"
              onBack={leaveForm} onFail={cardFormFailed} onComplete={cardComplete} check={cardCheck} />
          </div>
        )}
      </>) : shopView ? (
        <div className="invoice-pay-section">
          <p style={{fontSize:"var(--inv-text)",color:"var(--muted)",lineHeight:1.6,textAlign:"center"}}>Not approved by the customer yet.</p>
        </div>
      ) : (
        <div className="invoice-pay-section">
          <p style={{fontSize:"var(--inv-text)",color:"var(--muted)",lineHeight:1.6,marginBottom:20,textAlign:"center"}}>Step 1: confirm the invoice is right. No money is taken. Step 2: the ways to pay show right here.</p>
          <button onClick={handleApprove} disabled={approving}
            style={{width:"100%",background:"var(--sidebar-bg)",color:"#fff",border:"none",padding:"16px 32px",fontSize:"var(--inv-text)",letterSpacing:".1em",textTransform:"uppercase",cursor:approving?"not-allowed":"pointer",fontFamily:"'DM Sans',sans-serif",opacity:approving?0.7:1,transition:"opacity .2s"}}>
            {approving ? "Processing…" : "Confirm order →"}
          </button>
          {approveFailed && (
            <p role="alert" style={{fontSize:"var(--inv-text)",color:"#c0392b",lineHeight:1.6,marginTop:12,textAlign:"center"}}>
              Something went wrong and your order was not confirmed. Please try again, or email us at <a href={`mailto:${SHOP_EMAIL}`} style={{color:"#8a6a20"}}>{SHOP_EMAIL}</a>.
            </p>
          )}
        </div>
      )}

      {/* Shipping address: shown while it can still be added, and whenever one is saved. */}
      {(shipSaved || !shipGone) && (
        <div className="inv-ship">
          <p className="inv-ship-title">Shipping address</p>
          {shipDraft ? (<>
            <div className="inv-ship-form">
              {SHIP_FIELDS.flatMap(([column, label, max]) => [column === "ship_address" ? (
                // The street: suggests real addresses as it is typed and checks the one filled in (AddressBox.jsx).
                <div key={column} className={`inv-ship-field${SHIP_WIDE.has(column) ? " wide" : ""}`} role="group" aria-label={label}>
                  <span aria-hidden="true">{label}</span>
                  <AddressBox label={label} autoComplete={SHIP_AUTOFILL[column]} maxLength={max}
                    parts={{ street: shipDraft.ship_address, city: shipDraft.ship_city, state: shipDraft.ship_state, zip: shipDraft.ship_zip, country: shipDraft.ship_country }}
                    onStreet={v => { setShipDraft(d => ({ ...d, ship_address: v })); setShipMsg(null); }}
                    onPick={p => { setShipDraft(d => ({ ...d, ship_address: p.street, ship_city: p.city, ship_state: p.state, ship_zip: p.zip, ship_country: p.country })); setShipMsg(null); }} />
                </div>
              ) : (
                <label key={column} className={`inv-ship-field${SHIP_WIDE.has(column) ? " wide" : ""}`}>
                  <span>{label}</span>
                  <input type={column === "ship_phone" ? "tel" : "text"} autoComplete={SHIP_AUTOFILL[column]} maxLength={max} value={shipDraft[column]}
                    {...(column === "ship_zip" && { inputMode: zipKeys(shipZip(shipDraft)), onFocus: () => setZipTyping(true), onBlur: () => setZipTyping(false) })}
                    onChange={e => { const v = e.target.value; setShipDraft(d => ({ ...d, [column]: v })); setShipMsg(null); }} />
                </label>
              ),
              // Right under the ZIP box (on a computer, under the ZIP and Country: src/index.css).
              column === "ship_zip" && <ZipNote key="zip-note" parts={shipZip(shipDraft)} typing={zipTyping} />])}
            </div>
            <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"center",marginTop:16}}>
              <button type="button" className="tap inv-ship-btn" onClick={saveShip} disabled={shipSaving}>{shipSaving ? "Saving…" : "Save address"}</button>
              <button type="button" className="tap inv-ship-link" onClick={() => { setShipDraft(null); setShipMsg(null); setZipHeld(false); }} disabled={shipSaving}>Cancel</button>
              {zipHeld && zipNote(shipZip(shipDraft)) && <p className="inv-ship-zip-held" role="status">{ZIP_HELD}</p>}
            </div>
          </>) : shipSaved ? (<>
            <div className="inv-ship-lines">{shipLines(order).map((line, i) => <div key={i}>{line}</div>)}</div>
            {!shopView && !shipGone && <button type="button" className="tap inv-ship-link" style={{marginTop:12}} onClick={openShip}>Change</button>}
          </>) : shopView ? (
            <p className="inv-ship-lines" style={{color:"var(--muted)"}}>No shipping address yet.</p>
          ) : (<>
            <p className="inv-ship-lines" style={{color:"var(--muted)",marginBottom:12}}>Where should Fonkiart send your order?</p>
            <button type="button" className="tap inv-ship-btn" onClick={openShip}>Add shipping address</button>
          </>)}
          {shipMsg && <p className={shipMsg.ok ? "inv-ship-ok" : "inv-ship-err"} role={shipMsg.ok ? "status" : "alert"}>{shipMsg.text}</p>}
        </div>
      )}

      <p style={{fontSize:"var(--inv-small)",color:"var(--muted)",textAlign:"center",marginTop:28,lineHeight:1.7}}>
        Questions? Contact us at <a href={`mailto:${SHOP_EMAIL}`} style={{color:"#8a6a20"}}>{SHOP_EMAIL}</a>
      </p>
      </div>{/* inv-side-steps */}
      </div>{/* inv-sides */}
    </div>
  );
}
