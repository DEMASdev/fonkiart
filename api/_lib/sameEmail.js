// The same email, however its letters were typed: "Ana@Example.com" is "ana@example.com". A sign-in is
// always lower case, and orders used to keep the email as the buyer typed it, so one capital letter hid
// an order from its own buyer (My Account, Track My Order, "Forgot password?").
export const lowerEmail = (value) => String(value ?? "").trim().toLowerCase();

// A query, for this email's rows in any capitals, and nothing but this email: "_" and "%" are no wild
// cards in it. PostgREST also reads "*" as one, and that has no escape, so an email's "*" is asked for
// as "any one letter": what comes back is always checked again (onlyTheirs). email: already lower case.
export const withEmail = (query, column, email) => query.ilike(column, email.replace(/[\\%_]/g, "\\$&").replace(/\*/g, "_"));
export const onlyTheirs = (rows, column, email) => (rows || []).filter(r => lowerEmail(r?.[column]) === email);
