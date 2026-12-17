// Pure helpers for the job radar (no network): normalise source records and score them.

export const stripHtml = (s) => String(s || '').replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

const day = (v) => {
  if (v == null || v === '') return '';
  const d = typeof v === 'number' ? new Date(v < 1e12 ? v * 1000 : v) : new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};
const httpsOnly = (u) => (/^https:\/\//i.test(String(u || '')) ? String(u) : '');

// Every source is mapped to the same shape.
export const NORMALIZE = {
  remotive: (j) => ({ id: `remotive-${j.id}`, source: 'Remotive', title: j.title, company: j.company_name, location: j.candidate_required_location || 'Remote', remote: true, url: j.url, date: day(j.publication_date), salary: j.salary || '', text: stripHtml(j.description) }),
  arbeitnow: (j) => ({ id: `arbeitnow-${j.slug}`, source: 'Arbeitnow', title: j.title, company: j.company_name, location: j.location || '', remote: !!j.remote, url: j.url, date: day(j.created_at), salary: '', text: stripHtml(j.description) }),
  jobicy: (j) => ({ id: `jobicy-${j.id}`, source: 'Jobicy', title: stripHtml(j.jobTitle), company: j.companyName, location: j.jobGeo || 'Remote', remote: true, url: j.url, date: day(j.pubDate), salary: j.annualSalaryMin ? `${j.annualSalaryMin}-${j.annualSalaryMax || ''} ${j.salaryCurrency || ''}`.trim() : '', text: stripHtml(j.jobDescription || j.jobExcerpt) }),
  remoteok: (j) => ({ id: `remoteok-${j.id}`, source: 'RemoteOK', title: j.position, company: j.company, location: j.location || 'Remote', remote: true, url: j.url, date: day(j.date || j.epoch), salary: j.salary_min ? `${j.salary_min}-${j.salary_max || ''} USD` : '', text: stripHtml(j.description) }),
  himalayas: (j) => ({ id: `himalayas-${j.guid || j.applicationLink}`, source: 'Himalayas', title: j.title, company: j.companyName, location: (j.locationRestrictions || []).join(', ') || 'Remote', remote: true, url: j.applicationLink || j.guid, date: day(j.pubDate), salary: j.minSalary ? `${j.minSalary}-${j.maxSalary || ''} ${j.currency || ''}`.trim() : '', text: stripHtml(j.description || j.excerpt) }),
};

export function clean(job) {
  return {
    ...job,
    title: String(job.title || '').slice(0, 160).trim(),
    company: String(job.company || '').slice(0, 100).trim(),
    location: String(job.location || '').slice(0, 160).trim(),
    url: httpsOnly(job.url),
    text: String(job.text || '').slice(0, 6000),
  };
}

const has = (hay, words) => words.filter((w) => hay.includes(w));
const GERMAN = /(fluent|native|business[- ]level|excellent|very good|strong)[^.]{0,40}\bgerman\b|\bgerman\b[^.]{0,25}(required|is a must|fluent|c1|c2|b2)|deutschkenntnisse|fließend(e)? deutsch|verhandlungssicher/i;
const DEV = /\b(developer|software engineer|frontend|backend|full[- ]?stack|devops engineer|data scientist|machine learning engineer)\b/i;
const OFF = /\b(account executive|account manager|sales|business development|copywriter|designer|marketing|recruiter|intern|internship|stage|werkstudent|praktikum)\b/i;

// Transparent rule score; the reasons are shown in the page.
export function ruleScore(job, p) {
  const title = job.title.toLowerCase();
  const body = job.text.toLowerCase();
  const reasons = [];
  let s = 0;
  const t = has(title, p.titleWords);
  if (t.length) { s += 3 + Math.min(2, t.length - 1); reasons.push(`заглавие: ${t.slice(0, 3).join(', ')}`); }
  const b = has(body, p.bodyWords);
  if (b.length) { s += Math.min(4, b.length); reasons.push(`текст: ${b.slice(0, 4).join(', ')}`); }
  const where = job.location.toLowerCase();
  const wide = /europe|emea|worldwide|anywhere|global|\beu\b|cet|cest/.test(where);
  if (/(bulgaria|sofia|българия|софия)/i.test(where)) { s += 4; reasons.push('България'); }
  else if (job.remote && has(where, p.goodPlaces).length) { s += 3; reasons.push('remote в Европа/света'); }
  else if (job.remote && (!where || where === 'remote')) { s += 1; reasons.push('remote, регионът не е посочен'); }
  else if (has(where, p.okPlaces).length) { s += 2; reasons.push('Швейцария'); }
  if ((/\b(usa|united states|us|canada|north america|americas|latam|brazil|india|philippines)\b/.test(where) && !wide) || has(body.slice(0, 1500), p.badPlaces).length) { s -= 5; reasons.push('друг регион'); }
  // a posting written in German almost always needs German
  const deWords = (job.text.slice(0, 1200).match(/\b(und|wir|für|mit|der|die|das|sind|unsere[nr]?|deine|ihre)\b/gi) || []).length;
  const german = GERMAN.test(job.text) || /german|deutsch/i.test(job.title) || deWords >= 8;
  if (german) { s -= 3; reasons.push('иска немски'); }
  if (DEV.test(job.title)) { s -= 5; reasons.push('развойна роля'); }
  if (OFF.test(job.title)) { s -= 5; reasons.push('друга професия'); }
  const target = /(bulgaria|sofia|българия|софия)/i.test(where) || has(where, p.okPlaces).length > 0;
  if (!job.remote && !target) { s -= 3; reasons.push('офис извън България/Швейцария'); }
  // must look like the profession at all: a title match or at least two profile words in the text
  const relevant = t.length > 0 || b.length >= 2;
  return { score: relevant ? s : Math.min(s, 0), reasons, german };
}

export function dedupe(jobs) {
  const seen = new Set();
  return jobs.filter((j) => {
    const k = `${j.title.toLowerCase()}|${j.company.toLowerCase()}`;
    if (!j.url || !j.title || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Final order: AI fit when present (0-100), otherwise the rule score scaled.
export const finalScore = (j) => (j.ai && Number.isFinite(j.ai.fit) ? Math.round(j.ai.fit * 0.7 + Math.min(10, Math.max(0, j.rule.score)) * 3) : Math.min(10, Math.max(0, j.rule.score)) * 8);
