# BASTION — Agentic Mission Control & Secure Data Gateway

**BASTION** is a full-stack cybersecurity command center for orchestrating **@Rovo (Jira / Atlassian)**, **@Copilot (M365 Studio)**, and **Databricks** behind a strict human-in-the-loop **Permission Gate**.

---

## Quick Start (Single Command)

Mock Mode is **ON by default**, with seeded Jira tickets (`PROJ-104`, `PROJ-112`, etc.), Databricks tables (`gold_sales.q4_churn_metrics`, `prod_gold.analytics`, `jira_sync_lakehouse`), 1 pre-seeded pending approval request, and 2 historical audit entries — zero external credentials required.

```bash
cd bastion
npm install
npm start
```

Open **http://localhost:3456** in your browser.

To run the automated security & workflow verification suite:

```bash
npm test
```

---

## Key Capabilities & Security Architecture

### 1. Hard Backend SQL Sanitizer (`server/sqlSanitizer.js`)
Enforced strictly on the backend, independent of any AI model:
- **Read-Only `SELECT` Only**: Rejects all non-`SELECT` statements.
- **Destructive Keyword & Stacked Query Blocker**: Blocks `DROP`, `DELETE`, `UPDATE`, `INSERT`, `ALTER`, `TRUNCATE`, `GRANT`, `REVOKE`, `CREATE`, `EXEC`, `MERGE`, `CALL`, and `;` stacked queries.
- **Automatic `LIMIT 100` Enforcement**: Automatically appends or caps `LIMIT` to `100` rows — even after manual operator SQL edits.
- **Plain-English SQL Translator, Dry-Run Estimator & SQL Diff**: Summarizes every query in plain English, estimates rows scanned and runtime, and highlights line-by-line diffs whenever an operator edits SQL manually.

### 2. PII / Sensitive Column Auto-Masking (`server/piiMasker.js`)
- Post-processes all Databricks query results on the backend before rendering in the UI.
- Automatically masks configured sensitive columns (`email`, `phone`, `ssn`, `salary`, `token`, `api_key`, `password`) and flags masked columns with a `PII MASKED` badge.
- Configurable live from the **Agent Rules** tab.

### 3. Kill Switch / Panic Freeze
- Prominent red **KILL SWITCH** button in the top bar.
- Immediately halts active agent loops, rejects all pending approval queue items (recording them as `FROZEN` in the audit ledger), and locks Databricks execution until manually re-armed.

### 4. Tamper-Evident Audit Ledger (`server/auditLedger.js`)
- SHA-256 hash-chained log recording requester, agent, target table, original SQL, edited SQL flag, decision (`APPROVED`, `DENIED`, `BLOCKED`, `FROZEN`), row count, and timestamp.
- Includes one-click **Verify Hash Chain** and **Export JSON / CSV** downloads.

### 5. Reusable Playbooks (Slash Commands)
- `/churn-check` — Cross-references high-priority Jira tickets with `gold_sales.q4_churn_metrics`.
- `/blocker-triage` — Triages active Jira Blocker SLA breaches in `jira_sync_lakehouse`.
- `/weekly-exec-brief` — Combines M365 Copilot QBR context with `prod_gold.analytics` ARR/NRR telemetry.
- Press **Cmd/Ctrl+K** anywhere to open the quick Command Palette.

### 6. Provider-Agnostic Adapter Layer (`server/agentAdapter.js`)
- All agent/model calls route through `runAgent(prompt, agentType, context)`.
- Defaults to **Mock Mode**; switch Mock Mode OFF and configure any OpenAI-compatible API or local model (Ollama/vLLM) via `.env` (see `.env.example`) or the in-app **API Settings** modal.

---

## Project Structure

```text
bastion/
├── .env.example              # Provider-agnostic environment template
├── package.json              # Single start command (`npm start`)
├── README.md
├── server/
│   ├── index.js              # Express server & REST API
│   ├── sqlSanitizer.js       # Hard SQL sanitizer, translator, dry-run & diff
│   ├── piiMasker.js          # Backend PII column auto-masker
│   ├── auditLedger.js        # SHA-256 hash-chained audit ledger + JSON/CSV export
│   ├── agentAdapter.js       # Provider-agnostic runAgent(prompt, agentType, context)
│   ├── workflowEngine.js     # Orchestrator, Playbooks, Gate lifecycle & Kill Switch
│   ├── mockData.js           # Seeded Jira tickets, Databricks tables & mock SQL runner
│   └── selfTest.js           # Automated security & workflow test suite
└── public/
    ├── index.html            # Cybersecurity Command Center UI
    ├── styles.css            # Dark slate/cyan/emerald styling
    └── app.js                # Interactive frontend for all 5 tabs & modals
```
