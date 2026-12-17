// Daily job radar run (GitHub Actions, Node 22, no dependencies):
// 1) fetch public job boards  2) score by transparent rules  3) ask a free open model (AI Workshop
// Worker) for a fit note on the best ones  4) write data/jobs.json and data/report.txt.
import { readFile, writeFile } from 'node:fs/promises';
import { NORMALIZE, clean, ruleScore, dedupe, finalScore } from './lib.mjs';

const WORKSHOP = process.env.WORKSHOP_URL || 'https://ai-workshop.mihov-emil.workers.dev';
const UA = { 'User-Agent': 'job-radar (github.com/emillion-lab/job-radar)', Accept: 'application/json' };
const report = [`== job-radar ${new Date().toISOString()} ==`];
const log = (s) => { report.push(s); console.log(s); };

async function getJSON(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function source(name, fn) {
  try {
    const raw = await fn();
    const jobs = raw.map((j) => { try { return clean(NORMALIZE[name](j)); } catch { return null; } }).filter(Boolean);
    log(`${name}: ${jobs.length} jobs`);
    return jobs;
  } catch (e) {
    log(`${name}: FAILED ${e.message}`);
    return [];
  }
}

const profile = JSON.parse(await readFile('data/profile.json', 'utf8'));
let seen = {};
try { seen = JSON.parse(await readFile('data/seen.json', 'utf8')); } catch { /* first run */ }
const today = new Date().toISOString().slice(0, 10);

const terms = profile.searchTerms.slice(0, 6);
const all = [
  ...(await source('remotive', async () => {
    const out = [];
    for (const t of terms) out.push(...((await getJSON(`https://remotive.com/api/remote-jobs?limit=40&search=${encodeURIComponent(t)}`)).jobs || []));
    return out;
  })),
  ...(await source('arbeitnow', async () => {
    const out = [];
    for (let p = 1; p <= 3; p++) out.push(...((await getJSON(`https://www.arbeitnow.com/api/job-board-api?page=${p}`)).data || []));
    return out;
  })),
  ...(await source('jobicy', async () => {
    const out = [];
    for (const tag of ['itil', 'servicenow', 'project-manager', 'it-manager']) {
      try { out.push(...((await getJSON(`https://jobicy.com/api/v2/remote-jobs?count=50&tag=${tag}`)).jobs || [])); } catch { /* tag may not exist */ }
    }
    return out;
  })),
  ...(await source('remoteok', async () => (await getJSON('https://remoteok.com/api')).filter((j) => j && j.id && j.position))),
  ...(await source('himalayas', async () => (await getJSON('https://himalayas.app/jobs/api?limit=100')).jobs || [])),
];

const jobs = dedupe(all).map((j) => ({ ...j, rule: ruleScore(j, profile) })).filter((j) => j.rule.score >= 3);
jobs.sort((a, b) => b.rule.score - a.rule.score);
log(`after rules: ${jobs.length} of ${all.length} look relevant`);

// AI fit notes for the best ones (free open model on Cloudflare; skipped quietly if unavailable)
const top = jobs.slice(0, profile.aiTopN || 16);
let aiCount = 0;
for (let i = 0; i < top.length; i += 8) {
  const batch = top.slice(i, i + 8);
  try {
    const r = await fetch(`${WORKSHOP}/api/jobs/score`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'User-Agent': UA['User-Agent'] }, signal: AbortSignal.timeout(120000),
      body: JSON.stringify({ model: profile.aiModel, profile: profile.profile, jobs: batch.map((j) => ({ id: j.id, title: j.title, company: j.company, location: j.location, text: j.text.slice(0, 1200) })) }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || r.status);
    for (const x of d.results || []) { const j = batch.find((b) => b.id === x.id); if (j) { j.ai = { fit: x.fit, why: x.why, gaps: x.gaps, model: d.model }; aiCount++; } }
  } catch (e) { log(`AI scoring batch ${i / 8 + 1}: FAILED ${e.message}`); }
}
log(`AI notes: ${aiCount}`);

for (const j of jobs) { if (!seen[j.id]) seen[j.id] = today; j.firstSeen = seen[j.id]; j.isNew = seen[j.id] === today; j.final = finalScore(j); }
jobs.sort((a, b) => b.final - a.final);
const keep = jobs.slice(0, 80).map(({ text, ...j }) => ({ ...j, snippet: text.slice(0, 400) }));

// forget ids not seen for 60 days
const cutoff = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
for (const [k, v] of Object.entries(seen)) if (v < cutoff) delete seen[k];

await writeFile('data/jobs.json', JSON.stringify({ updated: new Date().toISOString(), count: keep.length, jobs: keep }, null, 1));
await writeFile('data/seen.json', JSON.stringify(seen));
log(`saved ${keep.length} jobs (${keep.filter((j) => j.isNew).length} new today)`);
await writeFile('data/report.txt', report.join('\n') + '\n');
