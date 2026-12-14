// The shipping address on an order (Andy, 2026-11-17: "also make sure in the admin and for the
// user can add the shipping address !"): seven text columns on Orders. The shop's checkout fills
// them in, the client can add or change them on their invoice page, and the admin in
// Admin -> Orders. The server keeps its own copy of the limits (api/_lib/shipAddress.js;
// tests/shipAddress.test.js checks the two agree).

// [column, label, longest it may be, must it be filled in]
export const SHIP_FIELDS = [
  ["ship_name", "Full name", 201, true],
  ["ship_address", "Street address", 300, true],
  ["ship_city", "City", 100, true],
  ["ship_state", "State / province", 100, false],
  ["ship_zip", "ZIP / postal code", 30, false],
  ["ship_country", "Country", 100, true],
  ["ship_phone", "Phone (optional)", 50, false],
];
export const SHIP_COLUMNS = SHIP_FIELDS.map(([column]) => column);

// The browser's autofill names, so a phone can fill the form in one tap.
export const SHIP_AUTOFILL = {
  ship_name: "name",
  ship_address: "street-address",
  ship_city: "address-level2",
  ship_state: "address-level1",
  ship_zip: "postal-code",
  ship_country: "country-name",
  ship_phone: "tel",
};

const clean = (value) => (typeof value === "string" ? value.trim() : "");

// An address counts as saved once it has a street. The checkout's address is optional, so a
// buyer who skipped it has only their name (and maybe a phone) on the order, and the invoice
// page still asks them where to send it.
export const hasShipAddress = (order) => !!clean(order?.ship_address);

// The address in lines, to show it: name, street, "City, ST 12345", country, phone.
export function shipLines(order) {
  const v = (column) => clean(order?.[column]);
  const cityLine = [v("ship_city"), [v("ship_state"), v("ship_zip")].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [v("ship_name"), v("ship_address"), cityLine, v("ship_country"), v("ship_phone")].filter(Boolean);
}

// The form, filled in with what the order has saved; with no name saved yet, the client's name.
export function shipForm(order) {
  const form = Object.fromEntries(SHIP_COLUMNS.map(column => [column, typeof order?.[column] === "string" ? order[column] : ""]));
  if (!form.ship_name.trim() && typeof order?.client_name === "string") form.ship_name = order.client_name;
  return form;
}

// What was typed, checked and tidied for saving: { fields } (all seven; an empty one is null)
// or { problem } (what to tell the person typing).
export function shipFields(form) {
  const fields = {};
  for (const [column, label, max, required] of SHIP_FIELDS) {
    const s = clean(form?.[column]);
    if (required && !s) return { problem: `Please fill in: ${label}.` };
    if (s.length > max) return { problem: `${label.replace(" (optional)", "")} is too long: ${max} characters at most.` };
    fields[column] = s || null;
  }
  return { fields };
}

// A client's saved details (Admin -> Clients) as an order's shipping address: whatever they have.
export function shipFromClient(client) {
  const v = (value) => clean(value) || null;
  return {
    ship_name: v(client?.name),
    ship_address: v(client?.address),
    ship_city: v(client?.city),
    ship_state: v(client?.state),
    ship_zip: v(client?.zip),
    ship_country: v(client?.country),
    ship_phone: v(client?.phone),
  };
}
export const clientHasAddress = (client) => !!clean(client?.address);

// The United States as the shop writes it: what the checkout and Admin show as the example, and what the
// Shippo label code reads as the US (src/lib/shipLabel.js usCountry). Admin -> Orders' New Order starts a
// new client's Country with it, so it is saved (Andy, 2026-12-14: "it doesn't have country !").
export const US_COUNTRY = "USA";
// The states, DC and the territories US mail serves, by code and by name.
const US_STATES = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan",
  MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire",
  NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio",
  OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia",
  WI: "Wisconsin", WY: "Wyoming", DC: "District of Columbia", PR: "Puerto Rico", VI: "Virgin Islands", GU: "Guam",
  AS: "American Samoa", MP: "Northern Mariana Islands",
};
const plain = (value) => clean(value).toLowerCase().replace(/\./g, "").replace(/\s+/g, " ");
const US_STATE_WORDS = new Set(Object.entries(US_STATES).flatMap(([code, name]) => [code.toLowerCase(), plain(name)]));
// "FL", "fl", "Florida", "Washington D.C." ... a US state, by code or by name.
export const isUsState = (state) => US_STATE_WORDS.has(plain(state)) || plain(state) === "washington dc";

// A shipping address with its Country filled in when it was left empty and the state is a US state
// (the Add address pop-up, and an order saved from New Order). Anything else stays as it is.
export function withUsCountry(fields) {
  if (!fields || clean(fields.ship_country) || !isUsState(fields.ship_state)) return fields;
  return { ...fields, ship_country: US_COUNTRY };
}

// The ship-to an order saved in Admin -> Orders' New Order takes from its client: the client's whole
// address on file (or just typed, for a new client), their full name and phone. A client with no street
// gives none, so the order's Add address pop-up still fills in from the client's record later.
export const orderShipTo = (client) => (clientHasAddress(client) ? withUsCountry(shipFromClient(client)) : {});
