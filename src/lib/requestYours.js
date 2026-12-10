// "Request yours" on every sold piece (the owner, 2026-12-09, of a sold card on Past Works: "Sold ... But if you
// would like it .. Enquire to get a unique version for you! ... You want it"). A sold piece was a dead end; now it
// invites the collector who fell in love with it to ask Aliana for a one-of-a-kind version of their own. The words,
// shared by the card, the piece's window (src/components/RequestYours.jsx) and the request itself
// (src/components/PriceInquiryModal.jsx, its "version" form). The request goes the way every price inquiry goes:
// kept under Admin -> Requests and emailed to the shop (api/_lib/storeOps.js opRequest, kind "inquiry", version).
export const REQUEST_LINE = "Fell in love? Aliana can paint a one-of-a-kind version, just for you.";
export const REQUEST_BUTTON = "Request yours";
// What is being asked for, as the request names it: "A one-of-a-kind version of Madame PurpleRosy".
export const VERSION_OF = "A one-of-a-kind version of";
export const requestName = (item) => `${REQUEST_BUTTON}: ${VERSION_OF.toLowerCase()} ${item.title}`;
