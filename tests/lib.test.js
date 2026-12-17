import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NORMALIZE, clean, ruleScore, dedupe, stripHtml, finalScore } from '../scripts/lib.mjs';

const p = JSON.parse(readFileSync(new URL('../data/profile.json', import.meta.url)));
const job = (o) => clean({ id: 'x', title: 'IT Service Delivery Manager', company: 'Acme', location: 'Europe', remote: true, url: 'https://x.example/job', text: 'ITIL and ServiceNow, SLA ownership', ...o });

test('html is stripped and only https links are kept', () => {
  assert.equal(stripHtml('<p>Hello&nbsp;<b>world</b></p><script>x()</script>'), 'Hello world');
  assert.equal(clean({ url: 'javascript:alert(1)' }).url, '');
});

test('a service-management remote role in Europe scores high', () => {
  const r = ruleScore(job({}), p);
  assert.ok(r.score >= 8, JSON.stringify(r));
  assert.equal(r.german, false);
});

test('German requirement, US-only and developer roles are pushed down', () => {
  assert.ok(ruleScore(job({ text: 'ITIL. Fluent German is required.' }), p).german);
  assert.ok(ruleScore(job({ location: 'USA', text: 'ITIL' }), p).score < ruleScore(job({}), p).score);
  assert.ok(ruleScore(job({ title: 'Senior Backend Developer' }), p).score < 3);
});

test('Sofia office role gets the local bonus', () => {
  const r = ruleScore(job({ location: 'Sofia, Bulgaria', remote: false }), p);
  assert.ok(r.reasons.includes('България'));
});

test('normalizers map each source to one shape', () => {
  const r = NORMALIZE.remotive({ id: 1, title: 'T', company_name: 'C', candidate_required_location: 'Europe', url: 'https://r', publication_date: '2026-12-01T10:00:00', description: '<b>x</b>' });
  assert.deepEqual([r.id, r.company, r.date, r.text], ['remotive-1', 'C', '2026-12-01', 'x']);
  assert.equal(NORMALIZE.himalayas({ guid: 'g', title: 'T', companyName: 'C', pubDate: 1765000000, locationRestrictions: ['Bulgaria'] }).location, 'Bulgaria');
});

test('dedupe and final score', () => {
  assert.equal(dedupe([job({}), job({ id: 'y' }), job({ url: '' })]).length, 1);
  assert.ok(finalScore({ rule: { score: 8 }, ai: { fit: 90 } }) > finalScore({ rule: { score: 8 }, ai: { fit: 20 } }));
});

test('off-profession, onsite abroad and irrelevant remote jobs drop out', () => {
  assert.ok(ruleScore(job({ title: 'Freelance Copywriter', text: 'write texts' }), p).score <= 0);
  assert.ok(ruleScore(job({ title: 'Account Executive EMEA', text: 'ServiceNow, stakeholder' }), p).score < 3);
  assert.ok(ruleScore(job({ title: 'Operations Manager', location: 'Berlin', remote: false, text: 'Jira' }), p).score < ruleScore(job({ title: 'Operations Manager', text: 'Jira' }), p).score);
  assert.ok(ruleScore(job({ location: 'Zurich, Switzerland', remote: false }), p).score >= 8);
});

test('a posting written in German is flagged', () => {
  assert.ok(ruleScore(job({ location: 'Zürich', remote: false, text: 'Für unseren Kunden suchen wir eine Projektleiterin. Deine Aufgaben: Leitung und Steuerung der Projekte mit den Teams und die Koordination mit der IT, und das mit ITIL.' }), p).german);
});
