// Admin -> Clients: a search that finds nobody says the truth (round B, 2026-12-15). It said "No clients yet." even with
// collectors on the list, as if they were gone. Now it says what was looked for, in the gallery's word, with a quiet
// way back to the whole list; "No clients yet." is kept for a list with nobody in it. FAKE data only.
// Each test but the controls fails on 9f7a494. Run: node --test tests/clientsSearch.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, part, settle } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { addressBits, nothing } from "./parts/adminScreens.js";

const PEOPLE = [{ id: 1, name: "Ana Test", email: "ana@example.com" }, { id: 2, name: "Bo Rivera", email: "bo@example.com" }];
async function clientsTab(list) {
  const db = fakeAdminDb({ Clients: list, Orders: [] });
  const useOnce = await part("src/lib/useOnce.js");
  const Tab = await component("src/admin/ClientsTab.jsx", {
    ...(await addressBits()), "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ ok: true }) },
    "../components/PasswordInput": nothing, "../components/PasswordRules": nothing, "../components/CopyButton": nothing,
    "../lib/pwRules": { pwRulesMet: () => true }, "../lib/newPassword": { makePassword: () => "", collectorNote: () => "" },
    "./AskRow": { default: (await part("src/admin/AskRow.jsx", { "../lib/useOnce": useOnce })).default }, "../lib/useOnce": useOnce,
  });
  const screen = draw(Tab);
  await settle();
  const search = () => screen.find((n) => n.type === "input" && n.props.className === "crm-search")[0];
  const look = async (words) => { screen.type(search(), words); await settle(); };
  return { screen, search, look };
}

test("a search that finds nobody says what was looked for, never 'No clients yet.', and Clear the search brings everyone back", async () => {
  const { screen, search, look } = await clientsTab(PEOPLE);
  await look("smith");
  assert.match(screen.text(), /No collectors match “smith”\./);
  assert.doesNotMatch(screen.text(), /No clients yet/);
  assert.doesNotMatch(screen.text(), /Ana Test|Bo Rivera/);
  await screen.press("Clear the search"); await settle();
  assert.equal(search().props.value, "");
  assert.match(screen.text(), /Ana Test/);
  assert.match(screen.text(), /Bo Rivera/);
  assert.doesNotMatch(screen.text(), /No collectors match/);
  screen.close();
});

test("the line names the search as typed, spaces at either end aside; a search with spaces round it still finds", async () => {
  const { screen, look } = await clientsTab(PEOPLE);
  await look("  zed  ");
  assert.match(screen.text(), /No collectors match “zed”\./);
  await look(" rivera ");
  assert.match(screen.text(), /Bo Rivera/, "found, the spaces aside");
  assert.doesNotMatch(screen.text(), /Ana Test/);
  screen.close();
});

test("control: a list with nobody in it still says 'No clients yet.', with or without a search, and no Clear the search", async () => {
  for (const words of ["", "smith"]) {
    const { screen, look } = await clientsTab([]);
    if (words) await look(words);
    assert.match(screen.text(), /No clients yet\./, `search "${words}"`);
    assert.doesNotMatch(screen.text(), /No collectors match/);
    assert.equal(screen.has("Clear the search"), false);
    screen.close();
  }
});

test("control: a search that finds someone shows them, with no line about nobody", async () => {
  const { screen, look } = await clientsTab(PEOPLE);
  await look("ana");
  assert.match(screen.text(), /Ana Test/);
  assert.doesNotMatch(screen.text(), /No collectors match|No clients yet/);
  screen.close();
});
