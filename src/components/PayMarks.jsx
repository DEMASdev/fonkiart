// The small marks beside the ways to pay (src/components/PayRows.jsx): the footer's "Accepted Payments" badges
// (src/components/Footer.jsx), each in its own colour with its own word, drawn here for reading: every word at
// 14px or more (the owner's checkout, 2026-12-10). Each is drawn at its own size, one unit to one pixel (its
// width and height are its viewBox's), all 30px tall, so a word's fontSize is the size it is read at.
// tests/payWays.test.js checks the colours and words are the footer's; tests/payswitch.test.js the sizes. The
// footer keeps its own small row of them.
// Only real marks the site already has: Link has none, so its row says it in words.
const visa = <svg width="48" height="30" viewBox="0 0 48 30" xmlns="http://www.w3.org/2000/svg" aria-label="Visa"><rect width="48" height="30" rx="4" fill="#1A1F71"/><text x="24" y="20.5" fontFamily="Arial,sans-serif" fontSize="15" fontWeight="bold" fontStyle="italic" fill="#FFFFFF" textAnchor="middle">VISA</text></svg>;
const mastercard = <svg width="48" height="30" viewBox="0 0 48 30" xmlns="http://www.w3.org/2000/svg" aria-label="Mastercard"><rect width="48" height="30" rx="4" fill="#fff" stroke="#e0e0e0" strokeWidth="1"/><circle cx="18" cy="15" r="9" fill="#EB001B"/><circle cx="30" cy="15" r="9" fill="#F79E1B"/><path d="M24 7.7a9 9 0 0 1 0 14.6A9 9 0 0 1 24 7.7z" fill="#FF5F00"/></svg>;
const klarna = <svg width="62" height="30" viewBox="0 0 62 30" xmlns="http://www.w3.org/2000/svg" aria-label="Klarna"><rect width="62" height="30" rx="4" fill="#FFB3C7"/><text x="31" y="20" fontFamily="Arial,sans-serif" fontSize="14" fontWeight="bold" fill="#0B051D" textAnchor="middle">Klarna.</text></svg>;
const bank = <svg width="66" height="30" viewBox="0 0 66 30" xmlns="http://www.w3.org/2000/svg" aria-label="Bank"><rect width="66" height="30" rx="4" fill="#fff" stroke="#e0e0e0" strokeWidth="1"/><path d="M6 12.5L13 8l7 4.5z" fill="#1F2A44"/><rect x="7.5" y="13.5" width="2" height="6" fill="#1F2A44"/><rect x="12" y="13.5" width="2" height="6" fill="#1F2A44"/><rect x="16.5" y="13.5" width="2" height="6" fill="#1F2A44"/><rect x="6" y="20.5" width="14" height="2" fill="#1F2A44"/><text x="42" y="20" fontFamily="Arial,sans-serif" fontSize="14" fontWeight="bold" fill="#1F2A44" textAnchor="middle">Bank</text></svg>;
const zelle = <svg width="52" height="30" viewBox="0 0 52 30" xmlns="http://www.w3.org/2000/svg" aria-label="Zelle"><rect width="52" height="30" rx="4" fill="#6D1ED4"/><text x="26" y="20" fontFamily="Arial,sans-serif" fontSize="15" fontWeight="bold" fill="#FFFFFF" textAnchor="middle">Zelle</text></svg>;
const venmo = <svg width="62" height="30" viewBox="0 0 62 30" xmlns="http://www.w3.org/2000/svg" aria-label="Venmo"><rect width="62" height="30" rx="4" fill="#3D95CE"/><text x="31" y="20" fontFamily="Arial,sans-serif" fontSize="14" fontWeight="bold" fill="#FFFFFF" textAnchor="middle" letterSpacing=".5">Venmo</text></svg>;
const cashApp = <svg width="86" height="30" viewBox="0 0 86 30" xmlns="http://www.w3.org/2000/svg" aria-label="Cash App"><rect width="86" height="30" rx="4" fill="#00D632"/><text x="43" y="20" fontFamily="Arial,sans-serif" fontSize="14" fontWeight="bold" fill="#FFFFFF" textAnchor="middle" letterSpacing=".3">CASH APP</text></svg>;

const paypal = <svg width="66" height="30" viewBox="0 0 66 30" xmlns="http://www.w3.org/2000/svg" aria-label="PayPal"><rect width="66" height="30" rx="4" fill="#fff" stroke="#e0e0e0" strokeWidth="1"/><text x="33" y="20" fontFamily="Arial,sans-serif" fontSize="15" fontWeight="bold" fontStyle="italic" fill="#003087" textAnchor="end">Pay</text><text x="33" y="20" fontFamily="Arial,sans-serif" fontSize="15" fontWeight="bold" fontStyle="italic" fill="#009CDE" textAnchor="start">Pal</text></svg>;
// Each way's marks, by its id (src/lib/payWays.js).
const MARKS = {
  zelle,
  venmo,
  cashapp: cashApp,
  paypal,
  card: <>{visa}{mastercard}</>, // two cards say "card"; Stripe's form takes the rest too
  klarna,
  bank,
};
// The marks of one way (none for a way the site has no mark for).
export default function PayMarks({ way }) {
  return MARKS[way] ?? null;
}
