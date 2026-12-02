// How Admin -> Artworks saves a change (DEMAS 1579, Andy 2026-12-02, for Aliana: "When I go and mark sold
// on painting or do any adjustments, it doesn't have 'save' button, the changes go through though, but
// 'feels' odd to not to have to click save changes"). Both ways are built; Andy picks ONE, here:
//  "instant" (b): New and Sold save the moment they are tapped, as before, and each one now says so on
//    the piece ("✓ Saved: ..."), or says plainly that it wasn't saved and why.
//  "button"  (a): New and Sold only mark the change on the piece ("Not saved yet"); nothing is saved until
//    "Save changes" is pressed. The edit form's button says "Save changes" too. Leaving Artworks with
//    something not saved asks first, in the page itself (never one of the browser's pop-ups).
// Until Andy picks: "instant", which is how it already worked.
export const ART_SAVING = "instant";
export const ART_SAVING_WAYS = ["instant", "button"];
