// What a collector is told, BEFORE any money moves, when a piece in their cart can't be theirs:
// another collector has just started paying for it (api/_lib/pieceHold.js), or it belongs to the
// Private Collectors Room. The server says these lines; the checkout knows them by isSpokenFor and
// shows them calmly on the ways to pay, never as an error. One piece alone: the line as the owner
// wrote it (2026-12-10). In a cart of several: the same words, naming the piece.
export const FOUND_LINE = "This piece has just found its collector. Explore the collection for another favourite.";
export const foundLine = (title, alone) => (alone ? FOUND_LINE : `“${title}” has just found its collector. Explore the collection for another favourite.`);
export const roomLine = (title) => `“${title}” is reserved for our collectors, in the Private Collectors Room. Please sign in as a collector to acquire it.`;
// The piece has just found its collector (FOUND_LINE, foundLine): the checkout then offers no way to pay it, only
// "Explore the collection" (src/components/CheckoutModal.jsx).
export const isFound = (line) => /has just found its collector\./.test(String(line || ""));
// The piece such a line is about: the only one, or the one it names. null: none of them.
export const foundPiece = (line, items) => (!isFound(line) ? null : items.length === 1 ? items[0] : items.find((i) => String(line).startsWith(`“${i.title}”`)) || null);
export const isSpokenFor = (line) => /has just found its collector\.|is reserved for our collectors,/.test(String(line || ""));
