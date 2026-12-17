# Job Radar

A personal job radar for an IT service-management profile (ITIL, PRINCE2, ServiceNow, Jira; 20+ years
at HP, CSC/DXC, IBM): remote roles for European employers from Sofia, Sofia office roles, Switzerland.

**Live:** https://emillion-lab.github.io/job-radar/

## How it works

1. Every morning a GitHub Action (`collect.yml`) fetches public job boards with free APIs:
   Remotive, Arbeitnow, Jobicy, RemoteOK, Himalayas.
2. Transparent rules score each job (title and text keywords, location, German requirement,
   developer roles pushed down). The reasons are shown on every card.
3. The best ones get a fit note (0–100, why, what is missing) from a free open model through
   [AI Workshop](https://github.com/emillion-lab/ai-workshop) (Cloudflare Workers AI).
4. `data/jobs.json` is committed and the page shows it with filters (new today, no German, minimum score).

Edit **`data/profile.json`** to change what it looks for. The repo is public, so the profile has no
name or contact data. `data/report.txt` shows how many jobs each source returned on the last run.

Not covered yet: Bulgarian boards (jobs.bg, dev.bg) and LinkedIn — they have no free public API.

```
npm test          # rules and parsers, no network
npm run collect   # one real run (needs internet)
```

MIT · Emil Mihov
