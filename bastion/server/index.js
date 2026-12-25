/**
 * BASTION — Agentic Mission Control & Secure Data Gateway
 * Express Server & REST API
 */

const path = require('path');
const express = require('express');
const { BastionEngine } = require('./workflowEngine');
const { sanitizeSQL, BLOCKED_KEYWORDS, MAX_LIMIT } = require('./sqlSanitizer');

const app = express();
const engine = new BastionEngine();
const PORT = Number(process.env.PORT) || 3456;

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

// Full workspace state
app.get('/api/state', (_req, res) => {
  res.json(engine.getState());
});

// Select active routed agent
app.post('/api/agent/select', (req, res) => {
  const { agentKey } = req.body || {};
  res.json(engine.setSelectedAgent(agentKey));
});

// Submit prompt or /playbook command
app.post('/api/chat', async (req, res) => {
  try {
    const { prompt, agentKey, requester } = req.body || {};
    const state = await engine.submitPrompt({ prompt, agentKey, requester });
    res.json(state);
  } catch (err) {
    res.status(400).json({ error: err.message, state: engine.getState() });
  }
});

// Select an approval item to inspect in the Permission Gate
app.post('/api/approvals/:id/select', (req, res) => {
  res.json(engine.selectApproval(req.params.id));
});

// Edit SQL in Permission Gate (re-sanitizes + computes diff)
app.post('/api/approvals/:id/edit', (req, res) => {
  try {
    const { sql } = req.body || {};
    const state = engine.editApprovalSql(req.params.id, sql);
    res.json(state);
  } catch (err) {
    res.status(400).json({ error: err.message, state: engine.getState() });
  }
});

// Approve & Execute pending request
app.post('/api/approvals/:id/approve', (req, res) => {
  try {
    const { requester } = req.body || {};
    const state = engine.approveRequest(req.params.id, requester);
    res.json(state);
  } catch (err) {
    res.status(400).json({ error: err.message, state: engine.getState() });
  }
});

// Deny pending request
app.post('/api/approvals/:id/deny', (req, res) => {
  try {
    const { reason, requester } = req.body || {};
    const state = engine.denyRequest(req.params.id, reason, requester);
    res.json(state);
  } catch (err) {
    res.status(400).json({ error: err.message, state: engine.getState() });
  }
});

// Live SQL Sanitizer preview endpoint (for Agent Rules tester / live validation)
app.post('/api/sanitizer/check', (req, res) => {
  const { sql } = req.body || {};
  res.json({
    result: sanitizeSQL(sql),
    blockedKeywords: BLOCKED_KEYWORDS,
    maxLimit: MAX_LIMIT,
  });
});

// Kill Switch / Panic Freeze
app.post('/api/kill-switch/freeze', (req, res) => {
  const { requester } = req.body || {};
  res.json(engine.triggerPanicFreeze(requester));
});

app.post('/api/kill-switch/rearm', (_req, res) => {
  res.json(engine.rearmSystem());
});

// Update Mock Mode, PII Masking columns, or Provider-Agnostic endpoints
app.post('/api/settings', (req, res) => {
  res.json(engine.updateSettings(req.body || {}));
});

// Tamper-Evident Audit Log Exports (JSON & CSV)
app.get('/api/audit/export/json', (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="bastion-audit-log.json"');
  res.send(engine.audit.toJSON());
});

app.get('/api/audit/export/csv', (_req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="bastion-audit-log.csv"');
  res.send(engine.audit.toCSV());
});

app.get('/api/audit/verify', (_req, res) => {
  res.json(engine.audit.verifyIntegrity());
});

app.listen(PORT, () => {
  console.log(`\n  [BASTION] Agentic Mission Control & Secure Data Gateway`);
  console.log(`  [BASTION] Running at http://localhost:${PORT}`);
  console.log(`  [BASTION] Mock Mode: ${engine.getState().adapterConfig.mockMode ? 'ACTIVE (Local Sandbox)' : 'LIVE'}\n`);
});
