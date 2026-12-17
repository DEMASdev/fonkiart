// Paste the collector's details, on a phone (2026-12-17): the box grows while she is in it and shrank the moment her
// finger pressed a button below it, so Fill in and Picture slid up 44px mid-tap and the tap landed on nothing. Now the
// box keeps its height while it holds words, and pressing Picture leaves the empty box as it is. Also here: the grey
// examples in Clients read "e.g.", as New Order's do. All fail on 6514d28. Invented collectors only.
// Run: node --test tests/pasteBoxTap.test.js
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { component, draw, part, quiet, read, settle } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { addressBits, nothing } from "./parts/adminScreens.js";

const drawn = [];
afterEach(() => { for (const s of drawn.splice(0)) s.close(); });
const newClient = async () => {
  const db = fakeAdminDb({ Clients: [], Orders: [] });
  const useOnce = await part("src/lib/useOnce.js");
  const Clients = await component("src/admin/ClientsTab.jsx", {
    ...(await addressBits()), "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ ok: true }) },
    "../components/PasswordInput": nothing, "../components/PasswordRules": nothing, "../components/CopyButton": nothing,
    "../lib/pwRules": { pwRulesMet: () => true }, "../lib/newPassword": { makePassword: () => "", collectorNote: () => "" },
    "./AskRow": { default: (await part("src/admin/AskRow.jsx", { "../lib/useOnce": useOnce })).default }, "../lib/useOnce": useOnce,
  });
  const screen = draw(Clients);
  drawn.push(screen);
  await settle();
  await quiet(async () => { await screen.press("+ Add Client"); await settle(); });
  return screen;
};

test("the paste box is as tall with words in it as while she types, so Fill in stays under her finger", () => {
  const css = read("src/admin/adminTight.css");
  const height = (selector) => css.split(selector)[1]?.match(/^\s*\{[^}]*?(?:^|[;{\s])height:(\d+)px/)?.[1];
  assert.ok(height(".paste-fill-box:focus"), "control: the box has a height while she types");
  assert.equal(height(".paste-fill-box:not(:placeholder-shown)"), height(".paste-fill-box:focus"));
});

test("pressing Picture leaves the empty box open, so Picture stays under her finger too", async () => {
  const screen = await newClient();
  const [picture] = screen.find((n) => n.type === "button" && /paste-fill-picture/.test(String(n.props.className || "")));
  assert.ok(picture, "the Picture button");
  let held = 0;
  picture.props.onMouseDown?.({ preventDefault: () => { held++; } });
  assert.equal(held, 1, "the press does not take her out of the box");
  assert.equal(typeof picture.props.onClick, "function", "control: the tap still opens her pictures");
});

test("New Client's grey examples read e.g., so none is taken for a collector's own details", async () => {
  const screen = await newClient();
  const examples = screen.find((n) => n.type === "input" && n.props.placeholder && !/^Search/.test(n.props.placeholder)).map((n) => n.props.placeholder);
  assert.ok(examples.length >= 7, `control: the form's boxes are found (${examples.length})`);
  assert.deepEqual(examples.filter((p) => !p.startsWith("e.g. ")), []);
});
