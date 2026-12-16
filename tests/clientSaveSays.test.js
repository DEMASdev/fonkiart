// Save Client never refuses in silence (Andy, 2026-12-16: "Does not save!" — the email box was empty and nothing said so).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/admin/ClientsTab.jsx", import.meta.url), "utf8");

test("a missing name or email says so, never a bare return", () => {
  assert.doesNotMatch(src, /if \(!form\.name\s*\|\|\s*!form\.email\)\s*return;/);
  const guard = src.slice(src.indexOf("if (!form.name||!form.email)"), src.indexOf("const password = form.password"));
  assert.match(guard, /setSaveErr\(/);
  assert.match(guard, /email/);
});
