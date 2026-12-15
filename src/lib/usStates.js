// The US states for Admin's address forms (Andy, 2026-12-14: "the state doesn't have a drop down neither auto
// finishes when i enter the first letters of the state, like Mic... michiga or FL / florida or i can just click
// select it from the drop down"). The 50 states, DC and the US territories, each saved as its two letters, which
// the shipping labels need. Pure: no screen, no network (tests/usStates.test.js).

// [code, name]
export const US_STATES = [
  ["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"], ["CO", "Colorado"],
  ["CT", "Connecticut"], ["DE", "Delaware"], ["DC", "District of Columbia"], ["FL", "Florida"], ["GA", "Georgia"],
  ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"], ["KS", "Kansas"],
  ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"], ["MD", "Maryland"], ["MA", "Massachusetts"], ["MI", "Michigan"],
  ["MN", "Minnesota"], ["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"], ["NE", "Nebraska"], ["NV", "Nevada"],
  ["NH", "New Hampshire"], ["NJ", "New Jersey"], ["NM", "New Mexico"], ["NY", "New York"], ["NC", "North Carolina"],
  ["ND", "North Dakota"], ["OH", "Ohio"], ["OK", "Oklahoma"], ["OR", "Oregon"], ["PA", "Pennsylvania"], ["RI", "Rhode Island"],
  ["SC", "South Carolina"], ["SD", "South Dakota"], ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"],
  ["VA", "Virginia"], ["WA", "Washington"], ["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"],
  ["AS", "American Samoa"], ["GU", "Guam"], ["MP", "Northern Mariana Islands"], ["PR", "Puerto Rico"], ["VI", "U.S. Virgin Islands"],
];
const NAME = new Map(US_STATES);

// The old written short forms that are not the start of the name ("Fla." for Florida), and a few other ways people
// write a state. Short forms that ARE the start of the name ("Mich", "Calif") are found by the name itself.
const ALIASES = {
  fla: "FL", penna: "PA", wva: "WV", "w va": "WV", "w virginia": "WV", nmex: "NM", "n mex": "NM", ndak: "ND", "n dak": "ND",
  sdak: "SD", "s dak": "SD", "washington dc": "DC", "washington d c": "DC", "virgin islands": "VI", "us virgin islands": "VI",
  "n carolina": "NC", "s carolina": "SC", "n dakota": "ND", "s dakota": "SD", "n hampshire": "NH", "n jersey": "NJ",
  "n mexico": "NM", "n york": "NY", "r island": "RI", "ny state": "NY", "new york state": "NY", tex: "TX", cal: "CA",
};

// "N.C." -> "nc", "  West   Virginia " -> "west virginia".
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\./g, " ").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
const tight = (s) => fold(s).replace(/ /g, "");

// The United States, however it is written; blank counts too (the shop is in the US, and so are most collectors).
const US_NAMES = new Set(["", "us", "usa", "u s", "u s a", "united states", "united states of america", "the united states", "america", "estados unidos", "eeuu", "ee uu", "eua"]);
export const isUsCountry = (country) => US_NAMES.has(fold(country));

export const stateName = (code) => NAME.get(String(code ?? "").trim().toUpperCase()) || "";

// The two letters for what was written, only when it is certain: the two letters themselves, the full name, or a
// known short form ("Fla", "N.C.", "Mich"). Otherwise null (a guess is never saved as a state).
export function stateCode(text) {
  const f = fold(text);
  if (!f) return null;
  const t = f.replace(/ /g, "");
  if (t.length === 2 && NAME.has(t.toUpperCase())) return t.toUpperCase();
  if (ALIASES[f]) return ALIASES[f];
  if (ALIASES[t]) return ALIASES[t];
  const exact = US_STATES.find(([, name]) => fold(name) === f || tight(name) === t);
  if (exact) return exact[0];
  // A short form that is the start of exactly one name, four letters or more ("Mich", "Calif", "Mass", "Wisc").
  if (t.length >= 4) {
    const starts = US_STATES.filter(([, name]) => tight(name).startsWith(t));
    if (starts.length === 1) return starts[0][0];
  }
  return null;
}

// The states that match what has been typed so far, best first:
//   the two letters exactly ("FL", "mi") · a known short form ("fla") · the name's start ("Mic", "flo") ·
//   the start of a later word ("carolina", "york", "dakota").
// Each is { code, name }. Nothing typed: all of them, in order.
export function matchStates(query) {
  const f = fold(query);
  if (!f) return US_STATES.map(([code, name]) => ({ code, name }));
  const t = f.replace(/ /g, "");
  const words = f.split(" ");
  const alias = ALIASES[f] || ALIASES[t];
  const scored = [];
  US_STATES.forEach(([code, name], at) => {
    const n = fold(name);
    const nw = n.split(" ");
    let score = null;
    if (t.length === 2 && code === t.toUpperCase()) score = 0;
    else if (alias === code) score = 1;
    else if (n.startsWith(f) || tight(name).startsWith(t)) score = 2;
    else if (nw.some((_, i) => i > 0 && words.every((w, k) => nw[i + k]?.startsWith(w)))) score = 3;
    else if (words.length > 1 && words.every((w, k) => nw[k]?.startsWith(w))) score = 2;
    if (score !== null) scored.push({ code, name, score, at });
  });
  return scored.sort((a, b) => a.score - b.score || a.at - b.at).map(({ code, name }) => ({ code, name }));
}
