/**
 * BASTION — Frontend Mission Control Application
 */

let appState = null;
let activeTab = 'workspace';
let isEditingSql = false;
let auditPreviewOpen = true;

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTime(iso) {
  if (!iso) return '--:--';
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function showToast(msg, isError = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.toggle('error', isError);
  el.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add('hidden'), 3400);
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    if (data.state) {
      appState = data.state;
      renderAll();
    }
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function highlightSql(sql) {
  const escaped = esc(sql);
  return escaped
    .replace(/\b(SELECT|FROM|WHERE|AND|OR|ORDER BY|GROUP BY|LIMIT|OFFSET|ASC|DESC|AS|COUNT|DISTINCT|JOIN|ON|IN|NOT|NULL|IS)\b/gi, '<span class="sql-kw">$1</span>')
    .replace(/(&#39;|')([^']*?)(&#39;|')/g, '<span class="sql-str">\'$2\'</span>')
    .replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="sql-num">$1</span>');
}

function switchTab(tab) {
  activeTab = tab;
  $$('.nav-tab').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tab));
  $$('.tab-panel').forEach((panel) => panel.classList.toggle('active', panel.id === `tab-${tab}`));
}

/* ==================== RENDERERS ==================== */

function renderHeader() {
  const { panicFrozen, pendingCount, adapterConfig, connections } = appState;

  // Panic banner & kill switch button
  $('#panic-banner').classList.toggle('hidden', !panicFrozen);
  const ksBtn = $('#btn-kill-switch');
  ksBtn.classList.toggle('armed-freeze', panicFrozen);
  $('#kill-switch-label').textContent = panicFrozen ? 'RE-ARM BASTION' : 'KILL SWITCH';

  // Mock Mode pill
  const mockOn = Boolean(adapterConfig.mockMode);
  $('#toggle-mock-mode').checked = mockOn;
  $('#mock-pill').classList.toggle('off', !mockOn);
  $('#mock-mode-label').textContent = mockOn ? 'MOCK MODE: ACTIVE' : 'LIVE GATEWAY MODE';
  $('#mock-mode-sub').textContent = mockOn ? '(Local Sandbox)' : `(${adapterConfig.model})`;

  // Queue badge
  const qBadge = $('#nav-queue-badge');
  qBadge.textContent = pendingCount;
  qBadge.classList.toggle('zero', pendingCount === 0);

  // Connection pills
  const setPill = (id, label, conn, dotClass) => {
    const el = $(id);
    el.classList.toggle('frozen', !conn.ok);
    el.innerHTML = `<span class="status-dot ${dotClass}"></span> ${label}: <strong>${esc(conn.status)}</strong>`;
  };
  setPill('#pill-rovo', 'Rovo', connections.rovo, '');
  setPill('#pill-copilot', 'Copilot', connections.copilot, 'cyan');
  setPill('#pill-databricks', 'Databricks', connections.databricks, 'amber');
}

function renderLeftPanel() {
  const { selectedAgent, workspaces, piiConfig, panicFrozen, activeApproval } = appState;

  const agents = [
    {
      key: '@Rovo',
      title: '@Rovo Agent (Jira / Atlassian)',
      sub: activeApproval?.status === 'PENDING' && activeApproval.agentKey === '@Rovo'
        ? 'Active, waiting on parse'
        : 'Ready for Jira & lakehouse',
      idle: selectedAgent !== '@Rovo',
      icon: '❖',
    },
    {
      key: '@Copilot',
      title: '@Copilot Agent (M365 Studio)',
      sub: selectedAgent === '@Copilot' ? 'Active, M365 context' : 'Idle, monitoring',
      idle: selectedAgent !== '@Copilot',
      icon: '✦',
    },
    {
      key: '@Orchestrator',
      title: '@Orchestrator (Unified Stream)',
      sub: selectedAgent === '@Orchestrator' ? 'Active, multi-agent router' : 'Unified routing',
      idle: selectedAgent !== '@Orchestrator',
      icon: '◎',
    },
  ];

  $('#agent-list').innerHTML = agents
    .map(
      (a) => `
      <button class="agent-card ${selectedAgent === a.key ? 'active' : ''}" data-select-agent="${a.key}">
        <span class="agent-icon">${a.icon}</span>
        <div>
          <div class="agent-name">${esc(a.title)}</div>
          <div class="agent-status">
            <span class="mini-dot ${a.idle ? 'idle' : ''}"></span>
            <span>${esc(a.sub)}</span>
          </div>
        </div>
      </button>`
    )
    .join('');

  $('#workspace-list').innerHTML = workspaces
    .map(
      (ws) => `
      <div class="ws-item" data-inspect-table="${esc(ws.table)}" title="Click to query ${esc(ws.table)}">
        <span class="ws-left">
          <span>${ws.icon === 'diamond' ? '◆' : '▤'}</span>
          <span>${esc(ws.name)}</span>
        </span>
        <span class="ws-status" style="${panicFrozen ? 'color:#f87171' : ''}">
          ● ${panicFrozen ? 'Locked' : esc(ws.status)}
        </span>
      </div>`
    )
    .join('');

  const piiOn = Boolean(piiConfig.enabled);
  $('#guardrail-pii-check').classList.toggle('off', !piiOn);
  $('#guardrail-pii-check').textContent = piiOn ? '✓' : '✕';
  $('#guardrail-pii-label').textContent = piiOn ? 'PII Auto-Masking: Active' : 'PII Auto-Masking: Paused';
}

function renderHandoffVisualizer() {
  const { handoffState, panicFrozen } = appState;
  const active = panicFrozen ? 'frozen' : handoffState.activeNode;
  const agentLabel = handoffState.agentLabel || '@Rovo';

  const nodeClass = (key) => {
    if (panicFrozen) return key === 'gate' ? 'blocked' : '';
    if (active === 'final_summary') return 'done';
    if (active === 'gate_paused') {
      if (['prompt', 'orch', 'agent'].includes(key)) return 'done';
      if (key === 'gate') return 'paused';
      return '';
    }
    if (active === 'gate_blocked' || active === 'gate_denied') {
      if (['prompt', 'orch', 'agent'].includes(key)) return 'done';
      if (key === 'gate') return 'blocked';
      return '';
    }
    if (key === 'prompt') return 'active-cyan';
    return '';
  };

  const gateText = panicFrozen
    ? '[GATE LOCKED]'
    : active === 'final_summary'
    ? '[GATE APPROVED]'
    : active === 'gate_blocked'
    ? '[GATE BLOCKED]'
    : active === 'gate_denied'
    ? '[GATE DENIED]'
    : '[GATE PAUSED]';

  $('#handoff-strip').innerHTML = `
    <span class="handoff-node ${nodeClass('prompt')}">User Prompt</span>
    <span class="handoff-arrow">→</span>
    <span class="handoff-node ${nodeClass('orch')}">@Orchestrator</span>
    <span class="handoff-arrow">→</span>
    <span class="handoff-node ${nodeClass('agent')}">${esc(agentLabel)}</span>
    <span class="handoff-arrow">→</span>
    <span class="handoff-node ${nodeClass('gate')}">${gateText}</span>
    <span class="handoff-arrow">→</span>
    <span class="handoff-node ${nodeClass('dbx')}">Databricks</span>
    <span class="handoff-arrow">→</span>
    <span class="handoff-node ${nodeClass('summary')}">Final Summary</span>
  `;
}

function renderChatStream() {
  const container = $('#chat-stream');
  const { messages } = appState;

  container.innerHTML = messages
    .map((m) => {
      if (m.role === 'user') {
        return `
          <div class="msg-user">
            <div>${esc(m.content)}</div>
            <div class="msg-meta">Operator • ${formatTime(m.timestamp)}</div>
          </div>`;
      }

      if (m.role === 'system') {
        return `<div class="msg-system ${m.severity === 'critical' ? 'critical' : ''}">${esc(m.content)}</div>`;
      }

      if (m.role === 'agent') {
        const noticeStatus = (m.gateNotice?.status || 'PENDING').toLowerCase();
        const noticeIcon =
          noticeStatus === 'approved' ? '✓' : noticeStatus === 'pending' ? '⚠' : '✕';

        return `
          <div class="msg-agent-row">
            <div class="msg-agent-avatar">${m.agentKey === '@Copilot' ? '✦' : '❖'}</div>
            <div class="msg-agent-card">
              <div class="msg-agent-name">
                <span>${esc(m.agent)}:</span>
                ${m.provider ? `<span class="provider-tag">${esc(m.provider)}</span>` : ''}
              </div>
              ${(m.steps || [])
                .map(
                  (s) => `
                <div class="step-block">
                  <div class="step-label">${esc(s.label)}:</div>
                  <div class="step-title">${esc(s.title)}</div>
                  ${s.detail ? `<div class="step-detail">${esc(s.detail)}</div>` : ''}
                </div>`
                )
                .join('')}
              ${
                m.gateNotice
                  ? `<div class="gate-notice ${noticeStatus}" data-select-approval="${esc(m.gateNotice.approvalId)}">
                      <span>${noticeIcon}</span>
                      <span>${esc(m.gateNotice.text)}</span>
                    </div>`
                  : ''
              }
            </div>
          </div>`;
      }

      if (m.role === 'result') {
        const cols = m.rows && m.rows.length > 0 ? Object.keys(m.rows[0]) : [];
        const maskedSet = new Set(m.maskedColumns || []);
        return `
          <div class="msg-agent-row">
            <div class="msg-agent-avatar">✓</div>
            <div class="msg-agent-card">
              <div class="msg-agent-name">
                <span>Databricks Execution Result • ${esc(m.targetTable)}</span>
                <span class="provider-tag">${m.rowCount} rows • ${m.executionMs}ms</span>
              </div>
              ${
                cols.length > 0
                  ? `<div class="result-table-wrap">
                      <table class="result-table">
                        <thead>
                          <tr>${cols
                            .map(
                              (c) =>
                                `<th>${esc(c)}${maskedSet.has(c) ? '<span class="pii-tag">PII MASKED</span>' : ''}</th>`
                            )
                            .join('')}</tr>
                        </thead>
                        <tbody>
                          ${m.rows
                            .map(
                              (r) =>
                                `<tr>${cols.map((c) => `<td>${esc(r[c])}</td>`).join('')}</tr>`
                            )
                            .join('')}
                        </tbody>
                      </table>
                    </div>`
                  : '<div class="muted small">Query returned 0 rows.</div>'
              }
              ${m.summary ? `<div class="summary-box"><strong>Final Summary:</strong> ${esc(m.summary)}</div>` : ''}
            </div>
          </div>`;
      }
      return '';
    })
    .join('');

  container.scrollTop = container.scrollHeight;
}

function renderPermissionGate() {
  const body = $('#gate-body');
  const req = appState.activeApproval;

  if (!req) {
    body.innerHTML = `<div class="muted small">No requests in Permission Gate yet. Run a prompt or playbook to inspect SQL before execution.</div>`;
  } else {
    const san = req.sanitizer || {};
    const riskClass =
      san.risk === 'BLOCKED' ? 'badge-blocked' : san.risk === 'SUSPICIOUS' ? 'badge-suspicious' : 'badge-safe';
    const statusLower = (req.status || 'PENDING').toLowerCase();
    const canApprove = req.status === 'PENDING' && san.allowed && !appState.panicFrozen;
    const canEdit = (req.status === 'PENDING' || req.status === 'BLOCKED') && !appState.panicFrozen;
    const canDeny = (req.status === 'PENDING' || req.status === 'BLOCKED') && !appState.panicFrozen;

    body.innerHTML = `
      <div class="gate-status-line">
        <span class="status-${statusLower}">${esc(req.status === 'PENDING' ? 'PENDING APPROVAL' : req.status)}</span>
        <span class="muted">• Request from ${esc(req.agent)}</span>
      </div>

      <div class="badge-row">
        <span class="badge ${riskClass}">SANITIZER: ${esc(san.statusLabel || 'SAFE • READ-ONLY • LIMIT 100 ENFORCED')}</span>
        <span class="badge badge-dryrun">⚡ ${esc(san.dryRun?.label || '~1.2k rows scanned • ~0.4s')}</span>
      </div>

      <div class="target-table-line">Target Table: <code>${esc(req.targetTable)}</code></div>

      <div class="translator-box">
        <div class="translator-label">PLAIN-ENGLISH SQL TRANSLATOR</div>
        <div>${esc(san.plainEnglish || '')}</div>
      </div>

      ${
        san.violations && san.violations.length
          ? `<div class="gate-notice blocked"><span>✕</span><span>${esc(san.violations.join(' | '))}</span></div>`
          : ''
      }

      ${
        isEditingSql
          ? `<textarea id="gate-sql-editor" class="sql-textarea" rows="7">${esc(req.currentSql)}</textarea>
             <div class="row-between">
               <span class="muted small">Hard Sanitizer re-checks &amp; enforces LIMIT 100 on save.</span>
               <div style="display:flex;gap:6px;">
                 <button type="button" id="btn-cancel-edit-sql" class="btn-outline">Cancel</button>
                 <button type="button" id="btn-save-edit-sql" class="btn-cyan">Save &amp; Validate SQL</button>
               </div>
             </div>`
          : `<pre class="sql-code-box">${highlightSql(req.currentSql)}</pre>`
      }

      ${
        req.edited && req.diff && req.diff.hasChanges
          ? `<div class="sql-diff-box">
              <div class="diff-title">MANUAL SQL DIFF (ORIGINAL → EDITED)</div>
              ${req.diff.lines
                .map(
                  (d) =>
                    `<div class="diff-line ${d.type}">${d.type === 'added' ? '+ ' : d.type === 'removed' ? '- ' : '  '}${esc(d.line)}</div>`
                )
                .join('')}
            </div>`
          : ''
      }

      <div class="gate-actions">
        <button type="button" id="btn-approve-exec" class="btn-emerald" ${canApprove ? '' : 'disabled'}>
          ✓ Approve &amp; Execute
        </button>
        <div class="gate-actions-row">
          <button type="button" id="btn-edit-sql" class="btn-amber" ${canEdit ? '' : 'disabled'}>
            ✎ ${isEditingSql ? 'Editing SQL...' : 'Edit SQL Query'}
          </button>
          <button type="button" id="btn-deny-req" class="btn-red" ${canDeny ? '' : 'disabled'}>
            ✕ Deny Request
          </button>
        </div>
      </div>
    `;
  }

  // Audit Log Preview
  const previewList = $('#audit-preview-list');
  previewList.classList.toggle('hidden', !auditPreviewOpen);
  $('#audit-chevron').textContent = auditPreviewOpen ? '▾' : '▸';

  previewList.innerHTML = (appState.auditLogs || [])
    .slice(0, 4)
    .map((entry) => {
      const cls = (entry.decision || '').toLowerCase();
      return `
        <div class="audit-preview-item ${cls}">
          <div class="audit-preview-top">
            <span>${esc(entry.decision)} ${formatTime(entry.timestamp)}</span>
            <span>${esc(entry.risk)} • ${entry.rowCount} row${entry.rowCount === 1 ? '' : 's'}</span>
          </div>
          <div class="audit-preview-sql">${esc(entry.executedSql.replace(/\s+/g, ' '))}</div>
        </div>`;
    })
    .join('');
}

function renderQueueTab() {
  const { approvals, pendingCount } = appState;
  $('#queue-summary-pill').textContent = `${pendingCount} Pending`;
  $('#queue-summary-pill').className = `badge ${pendingCount > 0 ? 'badge-amber' : 'badge-safe'}`;

  $('#queue-list').innerHTML = approvals
    .map((req) => {
      const riskCls =
        req.sanitizer?.risk === 'BLOCKED'
          ? 'badge-blocked'
          : req.sanitizer?.risk === 'SUSPICIOUS'
          ? 'badge-suspicious'
          : 'badge-safe';
      return `
        <div class="card">
          <div class="row-between">
            <strong>${esc(req.id)} • ${esc(req.agent)}</strong>
            <span class="badge ${req.status === 'APPROVED' ? 'badge-safe' : req.status === 'PENDING' ? 'badge-amber' : 'badge-blocked'}">${esc(req.status)}</span>
          </div>
          <div class="muted small mt-10">Table: <code>${esc(req.targetTable)}</code> • ${formatTime(req.createdAt)}</div>
          <div class="badge-row mt-10">
            <span class="badge ${riskCls}">${esc(req.sanitizer?.risk || 'SAFE')}</span>
            <span class="badge badge-dryrun">${esc(req.sanitizer?.dryRun?.label || '')}</span>
            ${req.edited ? '<span class="badge badge-amber">EDITED</span>' : ''}
          </div>
          <pre class="sql-code-box mt-10">${highlightSql(req.currentSql)}</pre>
          <div class="row-between mt-10">
            <button class="btn-cyan" data-open-in-gate="${esc(req.id)}">Inspect in Permission Gate</button>
            ${
              req.status === 'PENDING' && !appState.panicFrozen
                ? `<div style="display:flex;gap:6px;">
                    <button class="btn-emerald" style="padding:6px 10px;font-size:12px;" data-quick-approve="${esc(req.id)}">Approve</button>
                    <button class="btn-red" style="padding:6px 10px;font-size:12px;" data-quick-deny="${esc(req.id)}">Deny</button>
                   </div>`
                : ''
            }
          </div>
        </div>`;
    })
    .join('');
}

function renderRulesTab() {
  const { piiConfig, playbooks } = appState;
  $('#toggle-pii-masking').checked = Boolean(piiConfig.enabled);

  $('#pii-columns-chips').innerHTML = (piiConfig.columns || [])
    .map(
      (col) => `
      <span class="pii-chip">
        ${esc(col)}
        <button type="button" data-remove-pii="${esc(col)}" title="Remove">×</button>
      </span>`
    )
    .join('');

  $('#playbooks-grid').innerHTML = (playbooks || [])
    .map(
      (pb) => `
      <div class="playbook-card">
        <div>
          <div class="row-between">
            <span class="playbook-cmd">${esc(pb.command)}</span>
            <span class="badge badge-dryrun">${esc(pb.agent)}</span>
          </div>
          <div style="font-weight:600;margin-top:6px;">${esc(pb.name)}</div>
          <p class="muted small mt-10">${esc(pb.description)}</p>
          <ol class="playbook-steps">
            ${pb.steps.map((s) => `<li>${esc(s)}</li>`).join('')}
          </ol>
        </div>
        <button type="button" class="btn-cyan" data-run-playbook="${esc(pb.command)}">Run ${esc(pb.command)}</button>
      </div>`
    )
    .join('');
}

function renderAuditTab() {
  const { auditLogs, auditIntegrity } = appState;
  const badge = $('#audit-integrity-badge');
  badge.textContent = auditIntegrity.valid
    ? `CHAIN VERIFIED (${auditIntegrity.count} ENTRIES)`
    : `TAMPER DETECTED AT ${auditIntegrity.id}`;
  badge.className = `badge ${auditIntegrity.valid ? 'badge-safe' : 'badge-blocked'}`;

  $('#audit-table-body').innerHTML = auditLogs
    .map((e) => {
      const decCls = e.decision === 'APPROVED' ? 'badge-safe' : 'badge-blocked';
      return `
        <tr>
          <td class="mono-cell">${esc(e.id)}</td>
          <td class="mono-cell">${new Date(e.timestamp).toLocaleString()}</td>
          <td>${esc(e.requester)}</td>
          <td>${esc(e.agent)}</td>
          <td class="mono-cell">${esc(e.targetTable)}</td>
          <td><span class="badge ${decCls}">${esc(e.decision)}</span></td>
          <td>${e.edited ? '<span class="badge badge-amber">YES</span>' : '<span class="muted">No</span>'}</td>
          <td class="mono-cell">${e.rowCount}</td>
          <td class="mono-cell" style="max-width:260px;word-break:break-word;">${esc(e.executedSql)}</td>
          <td class="mono-cell muted" title="${esc(e.hash)}">${esc(e.hash.slice(0, 14))}…</td>
        </tr>`;
    })
    .join('');
}

function renderConnectionsTab() {
  const { adapterConfig, connections, tables } = appState;
  const cards = [
    {
      name: '@Rovo (Jira / Atlassian)',
      status: connections.rovo.status,
      ok: connections.rovo.ok,
      endpoint: adapterConfig.rovoEndpoint,
      mode: adapterConfig.mockMode ? 'Mock Sandbox (6 seeded PROJ tickets)' : 'Live Atlassian REST',
    },
    {
      name: '@Copilot (M365 Studio)',
      status: connections.copilot.status,
      ok: connections.copilot.ok,
      endpoint: adapterConfig.copilotEndpoint,
      mode: adapterConfig.mockMode ? 'Mock Sandbox (QBR & Teams context)' : 'Live Microsoft Graph',
    },
    {
      name: 'Databricks SQL Warehouse',
      status: connections.databricks.status,
      ok: connections.databricks.ok,
      endpoint: `${adapterConfig.databricksHost} (${adapterConfig.databricksWarehouseId})`,
      mode: 'Read-Only Enforced • LIMIT 100 • Human Gate Required',
    },
    {
      name: 'Provider-Agnostic LLM Adapter',
      status: adapterConfig.mockMode ? 'Mock Mode' : adapterConfig.model,
      ok: !appState.panicFrozen,
      endpoint: adapterConfig.baseUrl,
      mode: `Interface: runAgent(prompt, agentType, context)`,
    },
  ];

  $('#connections-cards').innerHTML = cards
    .map(
      (c) => `
      <div class="card">
        <div class="row-between">
          <h3>${esc(c.name)}</h3>
          <span class="badge ${c.ok ? 'badge-safe' : 'badge-blocked'}">${esc(c.status)}</span>
        </div>
        <div class="mono-cell muted mt-10">${esc(c.endpoint)}</div>
        <div class="small muted mt-10">${esc(c.mode)}</div>
      </div>`
    )
    .join('');

  $('#catalog-grid').innerHTML = Object.entries(tables)
    .map(
      ([tableName, meta]) => `
      <div class="card">
        <div class="row-between">
          <code style="color:var(--cyan);font-family:var(--font-mono);font-size:13px;">${esc(tableName)}</code>
          <span class="badge badge-safe">${esc(meta.status)}</span>
        </div>
        <p class="muted small mt-10">${esc(meta.description)}</p>
        <div class="chips-wrap mt-10">
          ${meta.columns
            .map(
              (col) =>
                `<span class="badge ${col.pii ? 'badge-amber' : 'badge-dryrun'}">${esc(col.name)}:${esc(col.type)}${col.pii ? ' [PII]' : ''}</span>`
            )
            .join('')}
        </div>
      </div>`
    )
    .join('');
}

function renderAll() {
  if (!appState) return;
  renderHeader();
  renderLeftPanel();
  renderHandoffVisualizer();
  renderChatStream();
  renderPermissionGate();
  renderQueueTab();
  renderRulesTab();
  renderAuditTab();
  renderConnectionsTab();
}

/* ==================== ACTIONS & EVENTS ==================== */

async function loadState() {
  appState = await api('/api/state');
  renderAll();
}

async function sendPrompt(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return;
  try {
    isEditingSql = false;
    appState = await api('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ prompt: trimmed, agentKey: appState.selectedAgent }),
    });
    renderAll();
    switchTab('workspace');
  } catch (err) {
    showToast(err.message, true);
  }
}

function openSettingsModal() {
  const cfg = appState.adapterConfig;
  $('#cfg-base-url').value = cfg.baseUrl || '';
  $('#cfg-model').value = cfg.model || '';
  $('#cfg-api-key').value = '';
  $('#cfg-dbx-host').value = cfg.databricksHost || '';
  $('#cfg-rovo-url').value = cfg.rovoEndpoint || '';
  $('#cfg-copilot-url').value = cfg.copilotEndpoint || '';
  $('#settings-modal').classList.remove('hidden');
}

function openCommandPalette() {
  $('#palette-modal').classList.remove('hidden');
  const input = $('#palette-input');
  input.value = '';
  renderPaletteItems('');
  setTimeout(() => input.focus(), 20);
}

function renderPaletteItems(query) {
  const q = query.trim().toLowerCase();
  const items = [
    { label: '/churn-check', sub: 'Run Q4 Churn & Jira Escalation Playbook', action: () => sendPrompt('/churn-check') },
    { label: '/blocker-triage', sub: 'Run Blocker SLA Breach Triage Playbook', action: () => sendPrompt('/blocker-triage') },
    { label: '/weekly-exec-brief', sub: 'Run Weekly Executive ARR & NRR Playbook', action: () => sendPrompt('/weekly-exec-brief') },
    { label: 'Test Blocked SQL (DROP TABLE)', sub: 'Verify Hard SQL Sanitizer blocks destructive queries', action: () => sendPrompt('DROP TABLE gold_sales.q4_churn_metrics;') },
    { label: 'Go to Approval Queue', sub: 'Inspect all pending intercepted queries', action: () => switchTab('queue') },
    { label: 'Go to Agent Rules & SQL Tester', sub: 'Configure PII masking & test SQL sanitizer', action: () => switchTab('rules') },
    { label: 'Go to Tamper-Evident Audit Logs', sub: 'Verify SHA-256 hash chain & export JSON/CSV', action: () => switchTab('audit') },
    { label: 'Open API / Provider Settings', sub: 'Configure OpenAI-compatible or local LLM endpoints', action: () => openSettingsModal() },
  ].filter((i) => !q || i.label.toLowerCase().includes(q) || i.sub.toLowerCase().includes(q));

  const container = $('#palette-results');
  container.innerHTML = items
    .map(
      (i, idx) => `
      <button type="button" class="palette-item" data-palette-idx="${idx}">
        <div>
          <div style="font-weight:600;">${esc(i.label)}</div>
          <div class="palette-item-sub">${esc(i.sub)}</div>
        </div>
        <span class="muted">↵</span>
      </button>`
    )
    .join('');

  container._actions = items;
}

function bindEvents() {
  // Navigation tabs
  $$('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Mock Mode toggle
  $('#toggle-mock-mode').addEventListener('change', async (e) => {
    try {
      appState = await api('/api/settings', {
        method: 'POST',
        body: JSON.stringify({ adapter: { mockMode: e.target.checked } }),
      });
      renderAll();
      showToast(e.target.checked ? 'Mock Mode ACTIVE (Local Sandbox)' : 'Switched to Live Gateway Mode');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Kill Switch / Panic Freeze
  const toggleKillSwitch = async () => {
    try {
      if (appState.panicFrozen) {
        appState = await api('/api/kill-switch/rearm', { method: 'POST' });
        showToast('BASTION re-armed. Permission Gate active.');
      } else {
        appState = await api('/api/kill-switch/freeze', { method: 'POST' });
        showToast('KILL SWITCH ENGAGED — Queue rejected & Databricks locked.', true);
      }
      renderAll();
    } catch (err) {
      showToast(err.message, true);
    }
  };
  $('#btn-kill-switch').addEventListener('click', toggleKillSwitch);
  $('#btn-rearm-banner').addEventListener('click', toggleKillSwitch);

  // Settings & Command Palette triggers
  $('#btn-open-settings').addEventListener('click', openSettingsModal);
  $('#btn-conn-settings').addEventListener('click', openSettingsModal);
  $('#btn-search-palette').addEventListener('click', openCommandPalette);

  // Close modals
  $$('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => $(`#${btn.dataset.closeModal}`).classList.add('hidden'));
  });
  $$('.modal-backdrop').forEach((bg) => {
    bg.addEventListener('click', (e) => {
      if (e.target === bg) bg.classList.add('hidden');
    });
  });

  // Save settings
  $('#settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      adapter: {
        baseUrl: $('#cfg-base-url').value,
        model: $('#cfg-model').value,
        databricksHost: $('#cfg-dbx-host').value,
        rovoEndpoint: $('#cfg-rovo-url').value,
        copilotEndpoint: $('#cfg-copilot-url').value,
      },
    };
    const keyVal = $('#cfg-api-key').value.trim();
    if (keyVal) payload.adapter.apiKey = keyVal;

    appState = await api('/api/settings', { method: 'POST', body: JSON.stringify(payload) });
    $('#settings-modal').classList.add('hidden');
    renderAll();
    showToast('Gateway settings updated.');
  });

  // Command palette search & select
  $('#palette-input').addEventListener('input', (e) => renderPaletteItems(e.target.value));
  $('#palette-results').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-palette-idx]');
    if (!btn) return;
    const item = $('#palette-results')._actions[Number(btn.dataset.paletteIdx)];
    $('#palette-modal').classList.add('hidden');
    if (item) item.action();
  });

  // Global keyboard shortcuts (Cmd/Ctrl+K, Escape)
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
    } else if (e.key === 'Escape') {
      $('#palette-modal').classList.add('hidden');
      $('#settings-modal').classList.add('hidden');
    }
  });

  // Chat submit
  $('#chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#chat-input');
    const val = input.value;
    input.value = '';
    sendPrompt(val);
  });

  // Quick playbook chips & mention inserts
  document.addEventListener('click', async (e) => {
    const pbBtn = e.target.closest('[data-playbook], [data-run-playbook]');
    if (pbBtn) {
      const cmd = pbBtn.dataset.playbook || pbBtn.dataset.runPlaybook;
      return sendPrompt(cmd);
    }

    const insertBtn = e.target.closest('[data-insert]');
    if (insertBtn) {
      const input = $('#chat-input');
      input.value = insertBtn.dataset.insert;
      input.focus();
      return;
    }

    const agentBtn = e.target.closest('[data-select-agent]');
    if (agentBtn) {
      appState = await api('/api/agent/select', {
        method: 'POST',
        body: JSON.stringify({ agentKey: agentBtn.dataset.selectAgent }),
      });
      renderAll();
      return;
    }

    const wsBtn = e.target.closest('[data-inspect-table]');
    if (wsBtn) {
      const input = $('#chat-input');
      input.value = `Inspect top records from ${wsBtn.dataset.inspectTable}`;
      input.focus();
      return;
    }

    const selApp = e.target.closest('[data-select-approval], [data-open-in-gate]');
    if (selApp) {
      const id = selApp.dataset.selectApproval || selApp.dataset.openInGate;
      isEditingSql = false;
      appState = await api(`/api/approvals/${id}/select`, { method: 'POST' });
      renderAll();
      if (selApp.dataset.openInGate) switchTab('workspace');
      return;
    }

    const qApprove = e.target.closest('[data-quick-approve]');
    if (qApprove) {
      try {
        appState = await api(`/api/approvals/${qApprove.dataset.quickApprove}/approve`, { method: 'POST' });
        renderAll();
        showToast('Query approved & executed with PII masking.');
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const qDeny = e.target.closest('[data-quick-deny]');
    if (qDeny) {
      try {
        appState = await api(`/api/approvals/${qDeny.dataset.quickDeny}/deny`, { method: 'POST' });
        renderAll();
        showToast('Query request denied.');
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    // Permission Gate Buttons
    if (e.target.closest('#btn-approve-exec')) {
      try {
        isEditingSql = false;
        appState = await api(`/api/approvals/${appState.activeApproval.id}/approve`, { method: 'POST' });
        renderAll();
        showToast('Approved & executed via BASTION Read-Only Gateway.');
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    if (e.target.closest('#btn-edit-sql')) {
      isEditingSql = !isEditingSql;
      renderPermissionGate();
      return;
    }

    if (e.target.closest('#btn-cancel-edit-sql')) {
      isEditingSql = false;
      renderPermissionGate();
      return;
    }

    if (e.target.closest('#btn-save-edit-sql')) {
      try {
        const edited = $('#gate-sql-editor').value;
        appState = await api(`/api/approvals/${appState.activeApproval.id}/edit`, {
          method: 'POST',
          body: JSON.stringify({ sql: edited }),
        });
        isEditingSql = false;
        renderAll();
        const san = appState.activeApproval.sanitizer;
        showToast(
          san.allowed
            ? san.limitAdjusted
              ? 'SQL updated — LIMIT 100 automatically enforced.'
              : 'SQL updated & validated by Hard Sanitizer.'
            : `Blocked by SQL Sanitizer: ${san.violations[0]}`,
          !san.allowed
        );
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    if (e.target.closest('#btn-deny-req')) {
      try {
        isEditingSql = false;
        appState = await api(`/api/approvals/${appState.activeApproval.id}/deny`, { method: 'POST' });
        renderAll();
        showToast('Request denied and recorded in Audit Ledger.');
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    if (e.target.closest('#btn-toggle-audit-preview')) {
      auditPreviewOpen = !auditPreviewOpen;
      renderPermissionGate();
      return;
    }

    // Remove PII column chip
    const remPii = e.target.closest('[data-remove-pii]');
    if (remPii) {
      const col = remPii.dataset.removePii;
      const nextCols = appState.piiConfig.columns.filter((c) => c !== col);
      appState = await api('/api/settings', { method: 'POST', body: JSON.stringify({ pii: { columns: nextCols } }) });
      renderAll();
      return;
    }

    // Sample SQL buttons in Rules tab
    const sampleBtn = e.target.closest('[data-sample]');
    if (sampleBtn) {
      $('#sanitizer-test-input').value = sampleBtn.dataset.sample;
      runSanitizerTest();
      return;
    }
  });

  // Rules tab: PII toggle & add column
  $('#toggle-pii-masking').addEventListener('change', async (e) => {
    appState = await api('/api/settings', { method: 'POST', body: JSON.stringify({ pii: { enabled: e.target.checked } }) });
    renderAll();
    showToast(e.target.checked ? 'PII Auto-Masking Enabled' : 'PII Auto-Masking Disabled');
  });

  $('#add-pii-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const col = $('#new-pii-col').value.trim().toLowerCase();
    if (!col) return;
    const nextCols = Array.from(new Set([...appState.piiConfig.columns, col]));
    appState = await api('/api/settings', { method: 'POST', body: JSON.stringify({ pii: { columns: nextCols } }) });
    $('#new-pii-col').value = '';
    renderAll();
    showToast(`Added PII masking rule for "${col}"`);
  });

  // Rules tab: Sanitizer tester
  $('#btn-run-sanitizer-test').addEventListener('click', runSanitizerTest);

  // Audit tab: Verify hash chain
  $('#btn-verify-chain').addEventListener('click', async () => {
    const res = await api('/api/audit/verify');
    showToast(
      res.valid ? `SHA-256 Chain Verified (${res.count} entries, head ${res.headHash.slice(0, 12)}…)` : 'Chain integrity mismatch!',
      !res.valid
    );
  });
}

async function runSanitizerTest() {
  const sql = $('#sanitizer-test-input').value;
  const { result } = await api('/api/sanitizer/check', { method: 'POST', body: JSON.stringify({ sql }) });
  const cls = result.risk === 'BLOCKED' ? 'badge-blocked' : result.risk === 'SUSPICIOUS' ? 'badge-suspicious' : 'badge-safe';
  $('#sanitizer-test-output').innerHTML = `
    <div class="badge-row">
      <span class="badge ${cls}">${esc(result.statusLabel)}</span>
      <span class="badge badge-dryrun">${esc(result.dryRun.label)}</span>
    </div>
    <div class="mt-10"><strong>Plain English:</strong> ${esc(result.plainEnglish)}</div>
    ${result.violations.length ? `<div style="color:#f87171;margin-top:6px;"><strong>Violations:</strong> ${esc(result.violations.join(' | '))}</div>` : ''}
    ${result.warnings.length ? `<div style="color:#fbbf24;margin-top:6px;"><strong>Warnings:</strong> ${esc(result.warnings.join(' | '))}</div>` : ''}
    ${result.allowed ? `<div class="mt-10"><strong>Enforced SQL:</strong><pre class="sql-code-box mt-10">${highlightSql(result.sanitizedSql)}</pre></div>` : ''}
  `;
}

// Init
bindEvents();
loadState().then(() => runSanitizerTest());
