// Something couldn't be loaded (no internet, the shop out of reach): said as it is, with Try Again.
// "Nothing here" and "not found" are only ever said when the shop itself answered so.
export default function LoadAgain({ what, onAgain, busy = false, color = "var(--ink)" }) {
  return (
    <div style={{ textAlign:"center", padding:"36px 8px" }} role="alert">
      <p style={{ fontSize:17, lineHeight:1.6, color, marginBottom:18 }}>We couldn&apos;t load {what} just now. Please check your internet and try again.</p>
      <button type="button" className="btn-p" style={{ background:"var(--gold)", fontSize:16 }} onClick={onAgain} disabled={busy}>{busy ? "One moment…" : "Try Again"}</button>
    </div>
  );
}
