// A small JSON note the server keeps for itself in a PRIVATE Storage bucket: the daily reminder's
// "last ran / last sent" (reminders.js), when a coupon went to a buyer who didn't finish paying or
// left art in their cart (couponMail.js), and who asked for no more coupons (unsubscribe.js, one
// note each). Nothing here is ever public: the bucket is made private the first time it is needed.
// Also each piece the collectors were told about, and who joined them by a door their Leads row
// doesn't show (newArtEmail.js). And the cover photo chosen for each collection (collectionCovers.js): the
// note stays private, and the shop is handed only its cleaned list of collection -> photo address. Likewise the
// collections pinned to the top of the shop (collectionPins.js): the shop is handed only their names. And the seasons
// switched on or off (seasons.js): the shop is handed only those switches.
const BUCKET = "system";

// Storage's answer for a note (or its bucket) that isn't there yet: statusCode "404", "... not found".
const missing = (error) => String(error?.statusCode) === "404" || error?.status === 404 || /not.?found/i.test(error?.message || "");

// The note, or {} when it doesn't exist yet (or can't be read). strict: a note that is there but
// can't be read throws instead, for a check that must never let a thing happen twice.
export async function readNote(db, file, { strict = false } = {}) {
  const { data, error } = await db.storage.from(BUCKET).download(file);
  if (error && strict && !missing(error)) throw new Error(`can't read ${BUCKET}/${file}: ${error.message || error}`);
  if (error || !data) return {};
  try { return JSON.parse(await data.text()) || {}; } catch (e) {
    if (strict) throw new Error(`${BUCKET}/${file} isn't readable: ${e.message}`, { cause: e });
    return {};
  }
}

// The names of the notes in a folder, [] when there are none yet. One that can't be read throws.
const LIST_AT_ONCE = 1000;
export async function listNotes(db, dir) {
  const names = [];
  for (;;) {
    const { data, error } = await db.storage.from(BUCKET).list(dir, { limit: LIST_AT_ONCE, offset: names.length, sortBy: { column: "name", order: "asc" } });
    if (error && !missing(error)) throw new Error(`can't list ${BUCKET}/${dir}: ${error.message || error}`);
    const page = (data || []).map(f => f.name);
    names.push(...page);
    if (page.length < LIST_AT_ONCE) return names;
  }
}

// Storage's answer for a note that is there already, when it may not be written over.
const taken = (error) => String(error?.statusCode) === "409" || error?.status === 409 || /already exists|duplicate/i.test(error?.message || "");

// Saves the note ONLY if there is none yet: "made", or "taken" when it is there already. Storage keeps
// one file per name, so of two at once exactly one is "made": a thing that must happen once claims its
// note first. Anything else throws.
export async function claimNote(db, file, state, what = "note") {
  const put = () => db.storage.from(BUCKET).upload(file, new Blob([JSON.stringify(state)], { type: "application/json" }), { contentType: "application/json", upsert: false });
  let { error } = await put();
  if (error && taken(error)) return "taken";
  if (error && /not.?found|bucket/i.test(error.message || "")) {
    const made = await db.storage.createBucket(BUCKET, { public: false });
    if (made.error && !/exist/i.test(made.error.message || "")) throw new Error(`${what} bucket: ${made.error.message}`);
    ({ error } = await put());
    if (error && taken(error)) return "taken";
  }
  if (error) throw new Error(`${what}: ${error.message || error}`);
  return "made";
}

// Saves the whole note. what: the words for an error ("reminder note").
export async function writeNote(db, file, state, what = "note") {
  const put = () => db.storage.from(BUCKET).upload(file, new Blob([JSON.stringify(state)], { type: "application/json" }), { contentType: "application/json", upsert: true });
  let { error } = await put();
  if (error && /not.?found|bucket/i.test(error.message || "")) {
    const made = await db.storage.createBucket(BUCKET, { public: false });
    if (made.error && !/exist/i.test(made.error.message || "")) throw new Error(`${what} bucket: ${made.error.message}`);
    ({ error } = await put());
  }
  if (error) throw new Error(`${what}: ${error.message || error}`);
}

// A file the server keeps that is not a JSON note: the shop's copy of each shipping label bought, a PDF (shipping.js).
// Same private bucket, written over if there. bytes: a Uint8Array. what: the words for an error.
export async function keepFile(db, file, bytes, contentType, what = "file") {
  const put = () => db.storage.from(BUCKET).upload(file, new Blob([bytes], { type: contentType }), { contentType, upsert: true });
  let { error } = await put();
  if (error && /not.?found|bucket/i.test(error.message || "")) {
    const made = await db.storage.createBucket(BUCKET, { public: false });
    if (made.error && !/exist/i.test(made.error.message || "")) throw new Error(`${what} bucket: ${made.error.message}`);
    ({ error } = await put());
  }
  if (error) throw new Error(`${what}: ${error.message || error}`);
}

// One of these private files, as bytes, or null when it isn't there (or can't be read). For the server alone.
export async function readFile(db, file) {
  const { data, error } = await db.storage.from(BUCKET).download(file);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

// A link to one of these private files that works for `seconds` only, or null when it isn't there (or can't be
// signed). Handed only to Admin, behind the admin sign-in (api/admin.js); the bucket itself stays private.
export async function signedLink(db, file, seconds) {
  const { data, error } = await db.storage.from(BUCKET).createSignedUrl(file, seconds);
  if (error || typeof data?.signedUrl !== "string") return null;
  return data.signedUrl;
}

// Deletes these notes (Admin -> Privacy, erasePerson.js). A note already gone is no error.
export async function removeNotes(db, files) {
  if (!files.length) return;
  const { error } = await db.storage.from(BUCKET).remove(files);
  if (error && !missing(error)) throw new Error(`can't delete from ${BUCKET}: ${error.message || error}`);
}
