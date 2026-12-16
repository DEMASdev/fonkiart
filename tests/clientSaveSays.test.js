// Save Client never refuses in silence (Andy, 2026-12-16: "Does not save!" — the email box was empty and nothing said so).
// Since "290a" (2026-12-16) an empty email box is allowed: a missing name, or an email that isn't one, says so.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/admin/ClientsTab.jsx", import.meta.url), "utf8");

test("a missing name or a wrong email says so, never a bare return", () => {
  assert.doesNotMatch(src, /if \(!form\.name\s*\|\|\s*!form\.email\)\s*return;/);
  assert.doesNotMatch(src, /if \(!form\.name\)\s*return;/);
  const guard = src.slice(src.indexOf("if (!form.name)"), src.indexOf("const password = "));
  assert.ok(guard.length > 0, "the guard sits before the password");
  assert.match(guard, /if \(!form\.name\) \{ setSaveErr\(/);
  assert.match(guard, /if \(email && !EMAIL_RE\.test\(email\)\) \{ setSaveErr\(/);
});
