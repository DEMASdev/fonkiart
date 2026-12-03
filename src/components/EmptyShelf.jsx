// What a buyer sees where a page of the shop has no pieces to show. Gallery words and one way on (Contact,
// or the shop), never a note for Aliana: "Add pieces via the Admin panel." used to show to every buyer who
// opened an empty collection, Art Prints among them (Andy, 2026-12-03: "YES WE SELL ! right now we are
// selling we just haven't put them in the website"). tests/emptyShelf.test.js holds every page to it.
export default function EmptyShelf({ title, line, action, onAction }) {
  return (
    <div className="gallery-empty">
      <h3>{title}</h3>
      {line && <p>{line}</p>}
      {onAction && <button type="button" className="btn-p gallery-empty-go" onClick={onAction}>{action}</button>}
    </div>
  );
}
