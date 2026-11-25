// The cart with each piece as the shop has it now. A cart is kept in the browser for weeks, with every
// piece as it was the day it went in, so a price changed since (or a sale ended) went on showing the
// old one, all the way to "Send $X with Zelle". Once the shop's pieces have loaded, the cart shows
// them instead (App.jsx). A piece the shop no longer shows stays as it was: the checkout asks the
// server anyway (op "cart-check"). Nothing to change: the same cart, so nothing is drawn or saved again.
export function liveCart(cart, artworks) {
  const byId = new Map((artworks || []).map(a => [a.id, a]));
  const live = cart.map((piece) => {
    const now = byId.get(piece.id);
    return now && JSON.stringify(now) !== JSON.stringify(piece) ? now : piece;
  });
  return live.some((piece, n) => piece !== cart[n]) ? live : cart;
}
