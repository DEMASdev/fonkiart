import { cartWays } from "../lib/payWays";
import { setMotion, useMotion } from "../lib/motion";

const SocialLink = ({ href, title, children }) => href ? (
  <a href={href} target="_blank" rel="noopener noreferrer" title={title}>{children}</a>
) : null;

// Accepted Payments shows Zelle, Venmo, Cash App and PayPal only when the Cart's checkout offers them: with the
// shop's own name for each in Admin -> Settings (cartWays, src/lib/payWays.js). No settings yet: neither, so a
// badge never shows for a way the shop may not take. tests/payWays.test.js ("THE FOOTER") holds it.
// Care & Delivery (src/pages/CarePage.jsx) sits beside Privacy (Andy, 2026-12-02); tests/care.test.js holds it.
// Under the links, the one Animations switch (MotionSwitch, below).
export default function Footer({ settings, onTrackOrder, onCare, onPrivacy, onGiveaway }) {
  const s = settings || {};
  const own = cartWays(settings);
  return (
    <footer className="footer" style={{ flexDirection:"column", alignItems:"flex-start", gap:20 }}>
      <div style={{ width:"100%", display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:16 }}>
        <div className="footer-logo">Fonkiart</div>
        <div className="footer-social">
          <SocialLink href={s.instagram} title="Instagram">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg>
          </SocialLink>
          <SocialLink href={s.facebook} title="Facebook">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>
          </SocialLink>
          <SocialLink href={s.tiktok} title="TikTok">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.79a8.18 8.18 0 004.78 1.52V6.84a4.86 4.86 0 01-1.01-.15z"/></svg>
          </SocialLink>
        </div>
      </div>
      <div style={{ width:"100%", display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:12 }}>
        <div>
          <div style={{ fontSize:16, letterSpacing:".1em", textTransform:"uppercase", color:"var(--muted)", marginBottom:10 }}>Accepted Payments</div>
          <div className="payment-logos">
            <svg viewBox="0 0 48 30" xmlns="http://www.w3.org/2000/svg" aria-label="Visa"><rect width="48" height="30" rx="4" fill="#1A1F71"/><text x="24" y="21" fontFamily="Arial,sans-serif" fontSize="14" fontWeight="bold" fontStyle="italic" fill="#FFFFFF" textAnchor="middle">VISA</text></svg>
            <svg viewBox="0 0 48 30" xmlns="http://www.w3.org/2000/svg" aria-label="Mastercard"><rect width="48" height="30" rx="4" fill="#fff" stroke="#e0e0e0" strokeWidth="1"/><circle cx="18" cy="15" r="9" fill="#EB001B"/><circle cx="30" cy="15" r="9" fill="#F79E1B"/><path d="M24 7.7a9 9 0 0 1 0 14.6A9 9 0 0 1 24 7.7z" fill="#FF5F00"/></svg>
            <svg viewBox="0 0 48 30" xmlns="http://www.w3.org/2000/svg" aria-label="American Express"><rect width="48" height="30" rx="4" fill="#2E77BC"/><text x="24" y="19" fontFamily="Arial,sans-serif" fontSize="10" fontWeight="bold" fill="#FFFFFF" textAnchor="middle" letterSpacing="1">AMEX</text></svg>
            <svg viewBox="0 0 48 30" xmlns="http://www.w3.org/2000/svg" aria-label="Discover"><rect width="48" height="30" rx="4" fill="#fff" stroke="#e0e0e0" strokeWidth="1"/><text x="21.7" y="17.6" fontFamily="Arial,sans-serif" fontSize="7.2" fontWeight="bold" fill="#231F20" letterSpacing=".2" textAnchor="end">DISC</text><circle cx="25" cy="15" r="3" fill="#F76F20"/><text x="28.7" y="17.6" fontFamily="Arial,sans-serif" fontSize="7.2" fontWeight="bold" fill="#231F20" letterSpacing=".2">VER</text></svg>
            <svg viewBox="0 0 48 30" xmlns="http://www.w3.org/2000/svg" aria-label="UnionPay"><rect width="48" height="30" rx="4" fill="#00447C"/><path d="M4 0h13l-6 30H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4z" fill="#E21836"/><path d="M31 0h13a4 4 0 0 1 4 4v22a4 4 0 0 1-4 4H25z" fill="#007B84"/><text x="24" y="19" fontFamily="Arial,sans-serif" fontSize="8.5" fontWeight="bold" fill="#FFFFFF" textAnchor="middle">UnionPay</text></svg>
            <svg viewBox="0 0 48 30" xmlns="http://www.w3.org/2000/svg" aria-label="Klarna"><rect width="48" height="30" rx="4" fill="#FFB3C7"/><text x="24" y="19.5" fontFamily="Arial,sans-serif" fontSize="10" fontWeight="bold" fill="#0B051D" textAnchor="middle">Klarna.</text></svg>
            <svg viewBox="0 0 48 30" xmlns="http://www.w3.org/2000/svg" aria-label="Bank"><rect width="48" height="30" rx="4" fill="#fff" stroke="#e0e0e0" strokeWidth="1"/><path d="M6 12.5L13 8l7 4.5z" fill="#1F2A44"/><rect x="7.5" y="13.5" width="2" height="6" fill="#1F2A44"/><rect x="12" y="13.5" width="2" height="6" fill="#1F2A44"/><rect x="16.5" y="13.5" width="2" height="6" fill="#1F2A44"/><rect x="6" y="20.5" width="14" height="2" fill="#1F2A44"/><text x="33" y="19" fontFamily="Arial,sans-serif" fontSize="10" fontWeight="bold" fill="#1F2A44" textAnchor="middle">Bank</text></svg>
            {own.zelle && <svg viewBox="0 0 48 30" xmlns="http://www.w3.org/2000/svg" aria-label="Zelle"><rect width="48" height="30" rx="4" fill="#6D1ED4"/><text x="24" y="20" fontFamily="Arial,sans-serif" fontSize="13" fontWeight="bold" fill="#FFFFFF" textAnchor="middle">Zelle</text></svg>}
            {own.venmo && <svg viewBox="0 0 48 30" xmlns="http://www.w3.org/2000/svg" aria-label="Venmo"><rect width="48" height="30" rx="4" fill="#3D95CE"/><text x="24" y="20" fontFamily="Arial,sans-serif" fontSize="11" fontWeight="bold" fill="#FFFFFF" textAnchor="middle" letterSpacing=".5">Venmo</text></svg>}
            {own.cashApp && <svg viewBox="0 0 48 30" xmlns="http://www.w3.org/2000/svg" aria-label="Cash App"><rect width="48" height="30" rx="4" fill="#00D632"/><text x="24" y="14" fontFamily="Arial,sans-serif" fontSize="7.5" fontWeight="bold" fill="#FFFFFF" textAnchor="middle" letterSpacing=".3">CASH</text><text x="24" y="23" fontFamily="Arial,sans-serif" fontSize="7.5" fontWeight="bold" fill="#FFFFFF" textAnchor="middle" letterSpacing=".3">APP</text></svg>}
            {own.paypal && <svg viewBox="0 0 48 30" xmlns="http://www.w3.org/2000/svg" aria-label="PayPal"><rect width="48" height="30" rx="4" fill="#fff" stroke="#e0e0e0" strokeWidth="1"/><text x="24" y="19.5" fontFamily="Arial,sans-serif" fontSize="11" fontWeight="bold" fontStyle="italic" fill="#003087" textAnchor="end">Pay</text><text x="24" y="19.5" fontFamily="Arial,sans-serif" fontSize="11" fontWeight="bold" fontStyle="italic" fill="#009CDE" textAnchor="start">Pal</text></svg>}
          </div>
        </div>
        <div className="footer-end">
          <div className="footer-links">
            <button className="track-order-btn" onClick={onTrackOrder}>Track my order</button>
            <button className="track-order-btn" onClick={onCare}>Care &amp; Delivery</button>
            <button className="track-order-btn" onClick={onPrivacy}>Privacy</button>
            {/* The Giveaway's rules and its entry (src/pages/GiveawayPage.jsx), quiet, beside the others. */}
            {onGiveaway && <button className="track-order-btn" onClick={onGiveaway}>Giveaway</button>}
          </div>
          <MotionSwitch />
          <div className="footer-copy">© {new Date().getFullYear()} Fonkiart · All rights reserved</div>
        </div>
      </div>
    </footer>
  );
}

// The shop's one Animations switch (the owner, 2026-12-10: "there should be a toggle turn off animations and that's
// it"), in the footer of every page and every look. On for every collector, whatever their device asks; a tap, Enter
// or Space turns the snow, the Home window, the ribbon, the stars and the shine still at once, and this browser keeps
// it for good (src/lib/motion.js). A screen reader hears "Animations, switch, on" (the On or Off beside it is for
// the eye). Its look: index.css, "The Animations switch".
function MotionSwitch() {
  const on = useMotion();
  return (
    <button type="button" role="switch" aria-checked={on} className="motion-switch" onClick={() => setMotion(!on)}>
      <span className="motion-switch-name">Animations</span>
      <span className="motion-switch-track" aria-hidden="true"><span className="motion-switch-knob" /></span>
      <span className="motion-switch-state" aria-hidden="true">{on ? "On" : "Off"}</span>
    </button>
  );
}
