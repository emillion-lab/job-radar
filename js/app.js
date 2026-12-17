// Job Radar page: reads data/jobs.json (written daily by the GitHub Action). Text via textContent only.
const $ = (id) => document.getElementById(id);
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let data = { jobs: [] };

function render() {
  const q = $('search').value.trim().toLowerCase();
  const min = Number($('minScore').value);
  $('minLbl').textContent = min;
  const list = data.jobs.filter((j) => j.final >= min
    && (!$('onlyNew').checked || j.isNew)
    && (!$('noGerman').checked || !j.rule.german)
    && (!q || `${j.title} ${j.company} ${j.location}`.toLowerCase().includes(q)));
  $('count').textContent = `${list.length} от ${data.jobs.length} обяви`;
  $('list').replaceChildren(...list.map((j) => {
    const card = h('article', 'card job');
    const sc = h('div', `score ${j.final >= 70 ? 'hi' : j.final >= 45 ? 'mid' : 'lo'}`, String(j.final));
    sc.title = 'Обща оценка 0–100';
    const body = h('div');
    const t = h('h2'); const a = h('a', null, j.title); if (j.url) { a.href = j.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; } t.append(a);
    body.append(t, h('div', 'meta', `${j.company} · ${j.location}${j.salary ? ' · ' + j.salary : ''} · ${j.source} · ${j.date || j.firstSeen}`));
    const badges = h('div', 'badges');
    if (j.isNew) badges.append(h('span', 'b new', 'НОВА'));
    if (j.remote) badges.append(h('span', 'b', 'remote'));
    if (j.rule.german) badges.append(h('span', 'b warn', 'иска немски'));
    body.append(badges);
    if (j.ai) {
      const ai = h('div', 'ai', `AI (${(j.ai.model || '').split('/').pop()}) · ${j.ai.fit}/100 — ${j.ai.why}`);
      if (j.ai.gaps) ai.append(h('span', 'gap', `Липсва: ${j.ai.gaps}`));
      body.append(ai);
    }
    body.append(h('div', 'why', `Правила (${j.rule.score}): ${j.rule.reasons.join(' · ')}`));
    card.append(sc, body);
    return card;
  }));
}

async function init() {
  try {
    const r = await fetch(`data/jobs.json?t=${Date.now()}`);
    data = await r.json();
    $('updated').textContent = data.updated ? `Обновено: ${new Date(data.updated).toLocaleString('bg-BG')}` : 'Още няма събрани обяви — първото събиране тече.';
  } catch { $('updated').textContent = 'Още няма събрани обяви — първото събиране тече.'; }
  for (const id of ['search', 'onlyNew', 'noGerman', 'minScore']) $(id).addEventListener('input', render);
  render();
}
init();
