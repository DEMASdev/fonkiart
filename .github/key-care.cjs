// =============================================================================
//  KEY CARE — one pattern for every repo. Added 2026-12-01.
//  Run daily by .github/workflows/key-care.yml. Reads .github/keys.json.
// =============================================================================
//
//  Andy, 2026-12-01: "all old and new keys need to be checked in a x amount of
//  time period and checked to make sure they are needed first , automatically
//  no claude needed !"
//
//  FOR EVERY KEY IN keys.json, EVERY DAY:
//   1. NEEDED?  Is the code that really uses it still in this repo? (A regex,
//      `neededIf`, over the repo's own files — the real call, never just the
//      env-var name, so the keep-alive code below can never count as a "use".)
//      Not needed -> ONE issue with the exact click to remove it. It is then
//      NOT kept alive: a key nobody uses should be allowed to die.
//   2. KEEP ALIVE?  Keys that die when idle (Brevo: 90 days without a successful
//      API call) have `keepalive.url`. If this job's last good call is
//      `everyDays` (30) old, missing, or `force` is ticked, it calls that URL.
//      The SITE makes the call with its own key — this job holds no secret.
//      Failure -> ONE issue (no repeats while it stays open). Works again ->
//      that issue is closed with a note, so Andy never chases a fixed thing.
//   3. EXPIRES BY DATE?  `expires: "YYYY-MM-DD"` -> ONE issue `warnDays` (21)
//      before, once per date. Better: `expiresFrom.url` — the SITE reports its
//      own token's date ({ ok:true, expires:"YYYY-MM-DD"|null }), so a renewed
//      token is picked up with no edit. If the site cannot read it (token
//      refused) -> ONE issue, closed by itself once it reads again.
//   4. NEW KEYS?  Any key-like env name the code reads (…KEY, …SECRET, …TOKEN,
//      …PASSWORD) that keys.json does not list -> ONE issue, once per name, so
//      a new key cannot slip in unwatched.
//
//  NO CRYING WOLF: every alert carries a fingerprint. "Not needed", "expires"
//  and "new key" alerts never repeat, even after Andy closes them (closing =
//  "I know, leave it"). A keep-alive failure repeats only after it was fixed
//  and broke again.
//
//  WHERE "LAST USED" COMES FROM: each good keep-alive leaves an artifact named
//  keycare-used--<id>[+<id>…] (kept 90 days). One list call, no secret.
//  If GitHub cannot list them, keys are USED rather than skipped: one extra
//  read costs nothing; a missed one can cost a contact form.
//
//  A crash, or an alert that could not be filed, makes the run RED, and
//  key-care-alarm.yml (watching this workflow BY NAME) files an issue.
// =============================================================================
'use strict';
const fs = require('fs');
const path = require('path');

const DAY = 86400000;
const MARK = 'keycare-used--';
const LABEL = 'key-care';
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.vercel', 'coverage']);
const KEYLIKE = /(KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIALS?|_SA)$/;
const ENV_REF = /(?:process\.env|import\.meta\.env)\.([A-Z][A-Z0-9_]*)|process\.env\[['"]([A-Z][A-Z0-9_]*)['"]\]|os\.environ(?:\.get\(|\[)['"]([A-Z][A-Z0-9_]*)['"]/g;

function walk(root, rel, out) {
  const abs = path.join(root, rel);
  let st; try { st = fs.statSync(abs); } catch { return out; }
  if (st.isFile()) { out.push({ rel, text: fs.readFileSync(abs, 'utf8') }); return out; }
  for (const name of fs.readdirSync(abs)) {
    if (SKIP_DIRS.has(name)) continue;
    const r = rel ? `${rel}/${name}` : name;
    const s = fs.statSync(path.join(root, r));
    if (s.isDirectory()) walk(root, r, out);
    else if (/\.(c?m?js|jsx|ts|tsx|py|ps1|sh)$/.test(name) && s.size < 2e6) out.push({ rel: r, text: fs.readFileSync(path.join(root, r), 'utf8') });
  }
  return out;
}

module.exports = async function keyCare({ github, context, core, fetchImpl = fetch, now = Date.now(), root = process.cwd(), force = process.env.FORCE === 'true' }) {
  const cfg = JSON.parse(fs.readFileSync(path.join(root, '.github/keys.json'), 'utf8'));
  const repo = context.repo;
  const scan = cfg.scan || ['api', 'src'];
  const files = scan.flatMap((p) => walk(root, p, []));
  const notes = [];                 // one line per key, for the run summary
  const used = [];                  // ids used this run -> the marker artifact
  const alerts = [];                // { fp, title, body, repeatAfterClose }
  const resolved = [];              // fps whose open issue should close

  // ---- last good use per key, from the marker artifacts ----
  const lastUse = {};
  let listedOk = true;
  try {
    const arts = await github.paginate(github.rest.actions.listArtifactsForRepo, { ...repo, per_page: 100 });
    for (const a of arts) {
      if (a.expired || !a.name.startsWith(MARK)) continue;
      for (const id of a.name.slice(MARK.length).split('+')) {
        if (!lastUse[id] || a.created_at > lastUse[id]) lastUse[id] = a.created_at;
      }
    }
  } catch (e) {
    listedOk = false;
    core.warning(`Could not list the last-use markers (${e.message}). Keys due for keep-alive will be used now, to be safe.`);
  }

  for (const k of cfg.keys) {
    const where = `**Where it lives:** ${k.lives}`;
    // 1. NEEDED?
    const re = new RegExp(k.neededIf.pattern);
    const inPaths = (f) => (k.neededIf.paths || scan).some((p) => f.rel === p || f.rel.startsWith(p + '/'));
    const hits = files.filter((f) => inPaths(f) && re.test(f.text)).map((f) => f.rel);
    if (!hits.length) {
      notes.push(`- **${k.name}** — NOT NEEDED: no code uses it any more. Alert filed (once).`);
      alerts.push({
        fp: `${k.id}:unneeded`,
        title: `Key no longer used: ${k.name}`,
        body: [`**${k.name}** is not used by any code in this repo any more, so it is not being kept alive.`,
          '', where, '', `**Proof:** no file under \`${(k.neededIf.paths || scan).join('`, `')}\` matches \`${k.neededIf.pattern}\`.`,
          '', `**To remove it:** ${k.removeClick || 'delete it where it lives (above).'}`,
          '', 'If it is still needed somewhere else, just close this issue — it will not ask again.'].join('\n'),
      });
      continue;
    }

    // 2. KEEP ALIVE?
    if (k.keepalive) {
      const every = k.keepalive.everyDays || 30;
      const last = lastUse[k.id];
      const age = last ? Math.floor((now - Date.parse(last)) / DAY) : null;
      const due = force || !listedOk || age === null || age >= every;
      const why = force ? 'forced by hand' : !listedOk ? 'last use unknown' : age === null ? 'no record of a previous use' : `${age} days since last use`;
      if (!due) {
        notes.push(`- **${k.name}** — needed (${hits[0]}); kept alive ${age} days ago, next in ${every - age}. Skipped.`);
        core.info(`SKIP ${k.id}: ${why} (under ${every})`);
      } else {
        let code = 0; let text = '';
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            const r = await fetchImpl(k.keepalive.url, { method: 'GET', headers: { 'user-agent': 'key-care (GitHub Actions)' } });
            code = r.status; text = (await r.text()).slice(0, 300);
          } catch (e) { code = 0; text = String(e.message || e).slice(0, 300); }
          if (code === 200 && text.includes('"ok":true')) break;
          if (attempt < 3) await new Promise((res) => setTimeout(res, 15000));
        }
        core.info(`USE ${k.id} (${why}): HTTP ${code} ${text}`);
        if (code === 200 && text.includes('"ok":true')) {
          used.push(k.id);
          resolved.push({ fp: `${k.id}:keepalive-failed`, note: `The keep-alive for **${k.name}** worked again (${new Date(now).toISOString().slice(0, 16)} UTC). Nothing to do — closing.` });
          notes.push(`- **${k.name}** — needed; USED NOW (${why}). Answer: \`${text}\``);
        } else {
          notes.push(`- **${k.name}** — needed; keep-alive FAILED (HTTP ${code}). Alert filed.`);
          alerts.push({
            fp: `${k.id}:keepalive-failed`, repeatAfterClose: true,
            title: `Keep-alive failed: ${k.name}`,
            body: [`The monthly keep-alive for **${k.name}** failed: HTTP ${code} — \`${text}\``,
              '', `**Why it matters:** ${k.dies}`, '', where,
              '', `**What to do:** ${k.fixClick}`,
              '', 'This job retries daily and closes this issue by itself once it works again.'].join('\n'),
          });
        }
      }
    } else {
      notes.push(`- **${k.name}** — needed (${hits[0]}).${k.keptAliveBy ? ` Kept alive by ${k.keptAliveBy}.` : ''}`);
    }

    // 3. EXPIRES BY DATE? Written in keys.json, or asked of the site.
    let expires = k.expires;
    if (k.expiresFrom) {
      let code = 0; let text = '';
      try {
        const r = await fetchImpl(k.expiresFrom.url, { method: 'GET', headers: { 'user-agent': 'key-care (GitHub Actions)' } });
        code = r.status; text = (await r.text()).slice(0, 300);
      } catch (e) { text = String(e.message || e).slice(0, 300); }
      let j = null; try { j = JSON.parse(text); } catch { /* not JSON */ }
      const fpDate = `${k.id}:date-unreadable`;
      if (code === 200 && j && j.ok === true && (j.expires === null || /^\d{4}-\d{2}-\d{2}$/.test(j.expires || ''))) {
        expires = j.expires;
        notes.push(`  - expiry read from the site: ${expires || 'none'}`);
        resolved.push({ fp: fpDate, note: `The expiry date of **${k.name}** can be read again (${expires || 'no expiry'}). Nothing to do — closing.` });
      } else {
        notes.push(`  - could NOT read its expiry (HTTP ${code}). Alert filed.`);
        alerts.push({
          fp: fpDate, repeatAfterClose: true,
          title: `Cannot read the expiry date: ${k.name}`,
          body: [`Asking the site for the expiry date of **${k.name}** failed: HTTP ${code} — \`${text}\``,
            '', 'Usually that means the key itself was refused: expired, revoked or deleted.', '', where,
            '', `**What to do:** ${k.renewClick || k.fixClick || 'make a new one where it lives and replace the value.'}`,
            '', 'This job retries daily and closes this issue by itself once it reads again.'].join('\n'),
        });
      }
    }
    if (expires) {
      const left = Math.floor((Date.parse(expires + 'T00:00:00Z') - now) / DAY);
      if (left <= (k.warnDays || 21)) {
        notes.push(`  - expires ${expires} (${left} days). Alert filed (once).`);
        alerts.push({
          fp: `${k.id}:expires:${expires}`,
          title: `Key ${left < 0 ? 'EXPIRED' : `expires in ${left} days`}: ${k.name}`,
          body: [`**${k.name}** ${left < 0 ? 'expired' : 'expires'} on **${expires}**.`, '', where,
            '', `**To renew:** ${k.renewClick || 'make a new one where it lives and replace the value.'}`,
            '', k.expiresFrom ? 'The new date is read from the site by itself; nothing to edit.'
              : 'After renewing, change `expires` for this key in `.github/keys.json` (or tell the session that owns this repo).'].join('\n'),
        });
      }
    }
  }

  // 4. NEW KEYS? key-like env names in code that keys.json does not list.
  const known = new Set([...cfg.keys.flatMap((k) => k.env || []), ...(cfg.notKeys || [])]);
  const seen = {};
  for (const f of files) {
    for (const m of f.text.matchAll(ENV_REF)) {
      const n = m[1] || m[2] || m[3];
      if (KEYLIKE.test(n) && !known.has(n)) (seen[n] = seen[n] || []).push(f.rel);
    }
  }
  for (const [n, where] of Object.entries(seen)) {
    notes.push(`- **${n}** — read by code but NOT in keys.json. Alert filed (once).`);
    alerts.push({
      fp: `env:${n}:unregistered`,
      title: `New key not watched yet: ${n}`,
      body: [`The code reads \`${n}\` (${[...new Set(where)].slice(0, 5).join(', ')}), but \`.github/keys.json\` does not list it,`,
        'so nothing checks whether it is still needed or whether it can expire or switch off.',
        '', '**To fix:** add it to `.github/keys.json` (or tell the session that owns this repo). If it is not a secret, add it to `notKeys`.',
        '', 'If you would rather not track it, close this issue — it will not ask again.'].join('\n'),
    });
  }

  // ---- file the alerts (deduplicated) and close what fixed itself ----
  if (alerts.length || resolved.length) {
    try { await github.rest.issues.createLabel({ ...repo, name: LABEL, color: 'B60205', description: 'Filed by the daily key-care check' }); } catch { /* exists */ }
    const issues = await github.paginate(github.rest.issues.listForRepo, { ...repo, state: 'all', labels: LABEL, per_page: 100 });
    const fpOf = (i) => ((i.body || '').match(/<!-- key-care:fp=(.+?) -->/) || [])[1];
    for (const a of alerts) {
      const prior = issues.filter((i) => fpOf(i) === a.fp);
      const blocking = a.repeatAfterClose ? prior.filter((i) => i.state === 'open') : prior;
      if (blocking.length) { core.info(`Already alerted (#${blocking[0].number}): ${a.fp}`); continue; }
      const made = await github.rest.issues.create({ ...repo, title: a.title, labels: [LABEL], body: `${a.body}\n\n<!-- key-care:fp=${a.fp} -->` });
      core.notice(`Opened issue #${made.data.number}: ${a.title}`);
    }
    for (const r of resolved) {
      for (const i of issues.filter((x) => x.state === 'open' && fpOf(x) === r.fp)) {
        await github.rest.issues.createComment({ ...repo, issue_number: i.number, body: r.note });
        await github.rest.issues.update({ ...repo, issue_number: i.number, state: 'closed' });
        core.notice(`Closed #${i.number}: keep-alive works again`);
      }
    }
  }

  const marker = path.join(process.env.RUNNER_TEMP || root, 'keycare-marker.txt');
  if (used.length) fs.writeFileSync(marker, `${new Date(now).toISOString()} ${used.join(' ')}\n`);
  core.setOutput('used', used.join('+'));
  core.setOutput('marker', marker);
  await core.summary.addHeading('Key care', 2).addRaw(notes.join('\n') + '\n').write();
  return { used, alerts: alerts.map((a) => a.fp), notes };
};
