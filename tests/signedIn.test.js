// Where signing in takes someone, ONCE (src/lib/landing.js). The site is told of a sign-in on every
// reload and each time the tab comes back to the front; it used to throw a signed-in visitor off the art
// and onto My Account every one of those times.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load, read } from "./parts/screen.js";

const BUYER = { id: "u1", user_metadata: { role: "buyer" } }, OTHER = { id: "u2", user_metadata: {} };
const at = (over) => ({ user: BUYER, was: undefined, byLink: false, hidden: false, stays: false, ...over });

test("signing in, in this tab: a buyer to My Account, anyone else to the Collectors Room", async () => {
  const { landing } = await load("src/lib/landing.js");
  assert.equal(landing(at({ was: "" })), "buyer-dashboard");
  assert.equal(landing(at({ was: "", user: OTHER })), "collectors-room");
  assert.equal(landing(at({ was: "u2" })), "buyer-dashboard", "someone else signs in");
});
test("the sign-in link in an email: the page it opened knows, the first thing it hears", async () => {
  const { landing, isSignInLink } = await load("src/lib/landing.js");
  assert.equal(landing(at({ byLink: true })), "buyer-dashboard");
  assert.equal(landing(at({ byLink: true, user: OTHER })), "collectors-room");
  assert.equal(landing(at({ byLink: true, was: "u1" })), null, "once");
  for (const [hash, is] of [["#access_token=abc&type=magiclink", true], ["#type=x&access_token=abc", true], ["", false], [undefined, false], ["#my_access_token=abc", false], ["#shop", false]]) assert.equal(isSignInLink(hash), is, String(hash));
});
test("NOT landed: a reload, the tab coming back, another tab signing in, a page that stays, nobody", async () => {
  const { landing } = await load("src/lib/landing.js");
  for (const [why, over] of [
    ["a reload (signed in already: the first it hears)", {}],
    ["the tab came back: told again of the same person", { was: "u1" }],
    ["a link's page, told again", { byLink: true, was: "u1" }],
    ["signed in in another tab, this one behind it", { was: "", hidden: true }],
    ["on a conversation or an invoice", { was: "", stays: true }],
    ["a sign-in link on a page that stays", { byLink: true, stays: true }],
    ["signed out", { user: null, was: "u1" }], ["nobody", { user: null, was: "" }],
  ]) assert.equal(landing(at(over)), null, why);
});
test("the site: both ways it hears of a sign-in go through it, remembering who was signed in; a sign-in that ran out leaves My Account", () => {
  const app = read("src/App.jsx");
  const heard = app.slice(app.indexOf("const heard = (u) =>"), app.indexOf("return () => subscription.unsubscribe();"));
  assert.match(heard, /const to = landing\(\{ user: u, was, byLink: BY_SIGN_IN_LINK, hidden: document\.hidden, stays: LINK_PAGES\.has\(pageRef\.current\) \}\);/);
  assert.ok(heard.indexOf("landing(") < heard.indexOf('was = u?.id || "";'), "asked first, remembered after");
  assert.match(heard, /if \(!u && pageRef\.current === "buyer-dashboard"\) setPage\("home"\);/);
  assert.equal((heard.match(/heard\(session\?\.user \|\| null\)/g) || []).length, 2);
  assert.match(app, /const BY_SIGN_IN_LINK = isSignInLink\(window\.location\.hash\);/, "read as the page opens, before it is taken out of the address");
  assert.ok(app.indexOf("const BY_SIGN_IN_LINK") < app.indexOf("export default function App()"));
});
