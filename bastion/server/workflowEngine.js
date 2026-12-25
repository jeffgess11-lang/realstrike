/**
 * BASTION Workflow Engine, Playbooks, Kill Switch / Panic Freeze & Gate State Machine
 */

const { sanitizeSQL, computeSqlDiff } = require('./sqlSanitizer');
const { maskRows, getPiiConfig, updatePiiConfig } = require('./piiMasker');
const { AuditLedger } = require('./auditLedger');
const { executeMockQuery, WORKSPACE_LIST, DATABRICKS_TABLES, JIRA_TICKETS } = require('./mockData');
const { runAgent, getAdapterConfig, updateAdapterConfig } = require('./agentAdapter');

const PLAYBOOKS = {
  '/churn-check': {
    command: '/churn-check',
    name: 'Q4 Churn & Jira Escalation Cross-Check',
    agent: '@Rovo',
    description: 'Fetches active high-priority Jira tickets and cross-references Q4 churn risk metrics in Databricks.',
    prompt: 'Check PROJ active high-priority customer tickets in Jira and cross-reference Q4 churn metrics from Databricks.',
    steps: ['Query Jira PROJ blockers', 'Generate read-only churn SQL', 'Pause at BASTION Permission Gate', 'Mask PII & synthesize risk report'],
  },
  '/blocker-triage': {
    command: '/blocker-triage',
    name: 'Blocker SLA Breach Triage',
    agent: '@Rovo',
    description: 'Identifies all Blocker-priority tickets approaching or past SLA breach from jira_sync_lakehouse.',
    prompt: 'Triage all active Jira blocker tickets and check SLA hours remaining in jira_sync_lakehouse.',
    steps: ['Inspect Jira Blocker queue', 'Prepare SLA lakehouse query', 'Pause at BASTION Permission Gate', 'Prioritize escalation list'],
  },
  '/weekly-exec-brief': {
    command: '/weekly-exec-brief',
    name: 'Weekly Executive ARR & NRR Brief',
    agent: '@Copilot',
    description: 'Combines M365 Copilot QBR notes with prod_gold.analytics ARR/NRR telemetry for leadership.',
    prompt: 'Prepare weekly executive brief combining M365 Copilot QBR notes with ARR and NRR from prod_gold.analytics.',
    steps: ['Gather M365 QBR context', 'Build read-only ARR snapshot SQL', 'Pause at BASTION Permission Gate', 'Deliver redacted executive summary'],
  },
};

class BastionEngine {
  constructor() {
    this.audit = new AuditLedger();
    this.panicFrozen = false;
    this.selectedAgent = '@Rovo';
    this.sessionId = '048';
    this.approvals = [];
    this.activeApprovalId = null;
    this.messages = [];
    this.handoffState = {
      activeNode: 'gate_paused',
      agentLabel: '@Rovo',
      gateStatus: 'GATE PAUSED',
    };

    this._seedInitialState();
  }

  _seedInitialState() {
    // 2 Historical Audit Entries (matching the reference design)
    this.audit.record({
      requester: 'Admin',
      agent: '@Rovo Agent',
      targetTable: 'sales_churn_tables',
      originalSql: 'SELECT COUNT(*) FROM sales_churn_tables LIMIT 100;',
      executedSql: 'SELECT COUNT(*) FROM sales_churn_tables LIMIT 100;',
      edited: false,
      decision: 'APPROVED',
      risk: 'SAFE',
      rowCount: 1,
      maskedColumns: [],
      reason: 'Routine churn table row count check',
      timestamp: new Date(Date.now() - 38 * 60 * 1000).toISOString(),
    });

    this.audit.record({
      requester: 'Admin',
      agent: '@Copilot Agent',
      targetTable: 'prod_gold.analytics',
      originalSql: 'SELECT customer_id, segment, arr_usd FROM prod_gold.analytics LIMIT 100;',
      executedSql: 'SELECT customer_id, segment, arr_usd FROM prod_gold.analytics LIMIT 100;',
      edited: false,
      decision: 'APPROVED',
      risk: 'SAFE',
      rowCount: 100,
      maskedColumns: [],
      reason: 'Executive dashboard refresh',
      timestamp: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
    });

    // 1 Pre-seeded Pending Approval Request (matching the screenshot!)
    const seededSql = `SELECT customer_id, account_name, churn_risk,\n  revenue_at_risk, jira_ticket_ref, account_email\nFROM gold_sales.q4_churn_metrics\nWHERE churn_risk > 0.65\n  AND region = 'North America'\nORDER BY revenue_at_risk DESC\nLIMIT 100;`;
    const check = sanitizeSQL(seededSql);

    const pendingReq = {
      id: 'REQ-0481',
      agent: '@Rovo Agent',
      agentKey: '@Rovo',
      requester: 'Admin',
      targetTable: 'gold_sales.q4_churn_metrics',
      originalSql: seededSql,
      currentSql: check.sanitizedSql,
      edited: false,
      diff: { hasChanges: false, lines: [] },
      sanitizer: check,
      status: 'PENDING',
      createdAt: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
      summaryAfterApproval:
        'Cross-reference complete: 4 North America accounts exceed the 0.65 churn risk threshold totaling $1.35M in revenue at risk, led by Acme Corp (PROJ-104, 0.91 risk) and VeloCloud Systems (PROJ-131, 0.86 risk). Sensitive contact emails were masked by BASTION.',
    };

    this.approvals.push(pendingReq);
    this.activeApprovalId = pendingReq.id;

    // Seeded Chat Stream
    this.messages = [
      {
        id: 'MSG-1',
        role: 'user',
        timestamp: new Date(Date.now() - 3 * 60 * 1000).toISOString(),
        content: 'Check PROJ active high-priority customer tickets in Jira and cross-reference Q4 churn metrics from Databricks.',
      },
      {
        id: 'MSG-2',
        role: 'agent',
        agent: '@Rovo Agent',
        agentKey: '@Rovo',
        timestamp: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
        steps: [
          {
            label: 'STEP 1',
            title: 'Fetched 12 active blocker tickets from Jira (PROJ-104, PROJ-112...)',
            detail: 'Correlated high-priority enterprise escalations with North America renewal accounts.',
          },
          {
            label: 'STEP 2',
            title: 'Databricks Parse Requested',
            detail: 'SQL query intercepted by BASTION Permission Gate prior to warehouse execution.',
          },
        ],
        gateNotice: {
          approvalId: pendingReq.id,
          status: 'PENDING',
          text: 'PAUSED FOR APPROVAL — Intercepted Databricks parse targeting gold_sales.q4_churn_metrics. Review pending query in Gatehouse.',
        },
      },
    ];
  }

  getState() {
    const pendingCount = this.approvals.filter((a) => a.status === 'PENDING').length;
    const activeApproval =
      this.approvals.find((a) => a.id === this.activeApprovalId) ||
      this.approvals.find((a) => a.status === 'PENDING') ||
      this.approvals[0] ||
      null;

    return {
      sessionId: this.sessionId,
      panicFrozen: this.panicFrozen,
      selectedAgent: this.selectedAgent,
      pendingCount,
      activeApproval,
      approvals: this.approvals,
      messages: this.messages,
      handoffState: this.handoffState,
      auditLogs: this.audit.list(),
      auditIntegrity: this.audit.verifyIntegrity(),
      workspaces: WORKSPACE_LIST,
      tables: DATABRICKS_TABLES,
      jiraTickets: JIRA_TICKETS,
      playbooks: Object.values(PLAYBOOKS),
      piiConfig: getPiiConfig(),
      adapterConfig: getAdapterConfig(),
      connections: {
        rovo: { name: 'Rovo', status: this.panicFrozen ? 'Frozen' : 'Connected', ok: !this.panicFrozen },
        copilot: { name: 'Copilot', status: this.panicFrozen ? 'Frozen' : 'Active', ok: !this.panicFrozen },
        databricks: { name: 'Databricks', status: this.panicFrozen ? 'Locked' : 'Secure', ok: !this.panicFrozen },
      },
    };
  }

  setSelectedAgent(agentKey) {
    if (['@Rovo', '@Copilot', '@Orchestrator'].includes(agentKey)) {
      this.selectedAgent = agentKey;
    }
    return this.getState();
  }

  selectApproval(approvalId) {
    const found = this.approvals.find((a) => a.id === approvalId);
    if (found) {
      this.activeApprovalId = found.id;
    }
    return this.getState();
  }

  /**
   * Handle a user prompt or slash playbook command
   */
  async submitPrompt({ prompt, agentKey, requester = 'Admin' }) {
    if (this.panicFrozen) {
      throw new Error('KILL SWITCH ACTIVE: All agent loops and Databricks execution are frozen. Re-arm BASTION to continue.');
    }

    const trimmed = String(prompt || '').trim();
    if (!trimmed) {
      throw new Error('Prompt cannot be empty.');
    }

    // Detect playbook slash command
    const firstToken = trimmed.split(/\s+/)[0].toLowerCase();
    const playbook = PLAYBOOKS[firstToken];
    let effectivePrompt = trimmed;
    let resolvedAgent = agentKey || this.selectedAgent;

    if (playbook) {
      effectivePrompt = `${playbook.command} — ${playbook.prompt}`;
      resolvedAgent = playbook.agent;
    } else if (/^@rovo\b/i.test(trimmed)) {
      resolvedAgent = '@Rovo';
    } else if (/^@copilot\b/i.test(trimmed)) {
      resolvedAgent = '@Copilot';
    } else if (/^@orchestrator\b/i.test(trimmed)) {
      resolvedAgent = '@Orchestrator';
    }

    this.selectedAgent = resolvedAgent;

    // Push user message
    this.messages.push({
      id: `MSG-${Date.now()}-U`,
      role: 'user',
      timestamp: new Date().toISOString(),
      content: trimmed,
      playbook: playbook ? playbook.command : null,
    });

    // Run provider-agnostic agent adapter
    const agentResult = await runAgent(effectivePrompt, resolvedAgent, {
      sessionId: this.sessionId,
      playbook: playbook?.command || null,
    });

    const check = sanitizeSQL(agentResult.proposedSql);
    const agentDisplay =
      agentResult.agent === '@Copilot'
        ? '@Copilot Agent'
        : agentResult.agent === '@Orchestrator'
        ? '@Orchestrator'
        : '@Rovo Agent';

    const reqId = `REQ-${String(482 + this.approvals.length)}`;
    const approval = {
      id: reqId,
      agent: agentDisplay,
      agentKey: agentResult.agent,
      requester,
      provider: agentResult.provider,
      targetTable: check.targetTable || agentResult.targetTable,
      originalSql: agentResult.proposedSql,
      currentSql: check.allowed ? check.sanitizedSql : agentResult.proposedSql,
      edited: false,
      diff: { hasChanges: false, lines: [] },
      sanitizer: check,
      status: check.allowed ? 'PENDING' : 'BLOCKED',
      createdAt: new Date().toISOString(),
      summaryAfterApproval: agentResult.summaryAfterApproval,
    };

    this.approvals.unshift(approval);
    this.activeApprovalId = approval.id;

    // If blocked immediately by Hard SQL Sanitizer, record to Audit Ledger!
    if (!check.allowed) {
      this.audit.record({
        requester,
        agent: agentDisplay,
        targetTable: approval.targetTable,
        originalSql: approval.originalSql,
        executedSql: approval.originalSql,
        edited: false,
        decision: 'BLOCKED',
        risk: 'BLOCKED',
        rowCount: 0,
        reason: check.violations.join('; '),
      });
    }

    this.handoffState = {
      activeNode: check.allowed ? 'gate_paused' : 'gate_blocked',
      agentLabel: agentResult.agent,
      gateStatus: check.allowed ? 'GATE PAUSED' : 'GATE BLOCKED',
    };

    this.messages.push({
      id: `MSG-${Date.now()}-A`,
      role: 'agent',
      agent: agentDisplay,
      agentKey: agentResult.agent,
      provider: agentResult.provider,
      timestamp: new Date().toISOString(),
      steps: agentResult.steps,
      gateNotice: {
        approvalId: approval.id,
        status: approval.status,
        text: check.allowed
          ? `PAUSED FOR APPROVAL — Intercepted Databricks parse targeting ${approval.targetTable}. Review pending query in Gatehouse.`
          : `BLOCKED BY SANITIZER — ${check.violations[0]} Execution prevented automatically.`,
      },
    });

    return this.getState();
  }

  /**
   * Manually edit SQL in the Permission Gate. Re-runs Hard SQL Sanitizer & computes SQL Diff.
   */
  editApprovalSql(approvalId, newSql) {
    const approval = this.approvals.find((a) => a.id === approvalId);
    if (!approval) throw new Error('Approval request not found.');
    if (approval.status !== 'PENDING' && approval.status !== 'BLOCKED') {
      throw new Error('Only pending or blocked requests can be edited.');
    }

    const check = sanitizeSQL(newSql);
    const nextSql = check.allowed ? check.sanitizedSql : String(newSql || '');
    const diff = computeSqlDiff(approval.originalSql, nextSql);

    approval.currentSql = nextSql;
    approval.edited = diff.hasChanges;
    approval.diff = diff;
    approval.sanitizer = check;
    approval.targetTable = check.targetTable || approval.targetTable;
    approval.status = check.allowed ? 'PENDING' : 'BLOCKED';

    return this.getState();
  }

  /**
   * Approve & Execute a pending query through the Hard SQL Sanitizer + PII Auto-Masker
   */
  approveRequest(approvalId, requester = 'Admin') {
    if (this.panicFrozen) {
      throw new Error('KILL SWITCH ACTIVE: Databricks execution is locked until manually re-armed.');
    }

    const approval = this.approvals.find((a) => a.id === approvalId);
    if (!approval) throw new Error('Approval request not found.');
    if (approval.status !== 'PENDING') {
      throw new Error(`Cannot approve request in status: ${approval.status}`);
    }

    // Re-validate through Hard SQL Sanitizer right before execution (defense in depth!)
    const finalCheck = sanitizeSQL(approval.currentSql);
    if (!finalCheck.allowed) {
      approval.status = 'BLOCKED';
      approval.sanitizer = finalCheck;
      this.audit.record({
        requester,
        agent: approval.agent,
        targetTable: approval.targetTable,
        originalSql: approval.originalSql,
        executedSql: approval.currentSql,
        edited: approval.edited,
        decision: 'BLOCKED',
        risk: 'BLOCKED',
        rowCount: 0,
        reason: finalCheck.violations.join('; '),
      });
      throw new Error(`SQL Sanitizer blocked execution: ${finalCheck.violations[0]}`);
    }

    // Enforce sanitized SQL (guaranteed LIMIT <= 100)
    const executedSql = finalCheck.sanitizedSql;
    approval.currentSql = executedSql;
    approval.sanitizer = finalCheck;

    // Execute read-only query in Mock Sandbox (or Databricks warehouse in live mode)
    const rawResult = executeMockQuery(executedSql);
    const { rows: safeRows, maskedColumns } = maskRows(rawResult.rows);

    approval.status = 'APPROVED';
    approval.executedAt = new Date().toISOString();
    approval.result = {
      table: rawResult.table,
      rowCount: safeRows.length,
      executionMs: rawResult.executionMs,
      maskedColumns,
      rows: safeRows,
    };

    // Update linked chat message gate notice
    for (const msg of this.messages) {
      if (msg.gateNotice && msg.gateNotice.approvalId === approval.id) {
        msg.gateNotice.status = 'APPROVED';
        msg.gateNotice.text = `APPROVED & EXECUTED — ${safeRows.length} rows returned in ${rawResult.executionMs}ms${
          maskedColumns.length ? ` (PII masked: ${maskedColumns.join(', ')})` : ''
        }.`;
      }
    }

    // Append execution result + final summary to chat stream
    this.messages.push({
      id: `MSG-${Date.now()}-R`,
      role: 'result',
      agent: approval.agent,
      agentKey: approval.agentKey,
      timestamp: new Date().toISOString(),
      approvalId: approval.id,
      targetTable: rawResult.table,
      rowCount: safeRows.length,
      executionMs: rawResult.executionMs,
      maskedColumns,
      rows: safeRows,
      summary: approval.summaryAfterApproval,
    });

    // Record tamper-evident audit entry
    this.audit.record({
      requester,
      agent: approval.agent,
      targetTable: rawResult.table,
      originalSql: approval.originalSql,
      executedSql,
      edited: approval.edited,
      decision: 'APPROVED',
      risk: finalCheck.risk,
      rowCount: safeRows.length,
      maskedColumns,
      reason: approval.edited ? 'Approved after manual SQL edit' : 'Approved via Permission Gate',
    });

    this.handoffState = {
      activeNode: 'final_summary',
      agentLabel: approval.agentKey,
      gateStatus: 'APPROVED',
    };

    return this.getState();
  }

  /**
   * Deny a pending request
   */
  denyRequest(approvalId, reason = 'Denied by operator in Permission Gate', requester = 'Admin') {
    const approval = this.approvals.find((a) => a.id === approvalId);
    if (!approval) throw new Error('Approval request not found.');
    if (approval.status !== 'PENDING' && approval.status !== 'BLOCKED') {
      throw new Error(`Cannot deny request in status: ${approval.status}`);
    }

    approval.status = 'DENIED';
    approval.deniedAt = new Date().toISOString();

    for (const msg of this.messages) {
      if (msg.gateNotice && msg.gateNotice.approvalId === approval.id) {
        msg.gateNotice.status = 'DENIED';
        msg.gateNotice.text = `DENIED BY OPERATOR — Query execution rejected. Zero rows queried.`;
      }
    }

    this.audit.record({
      requester,
      agent: approval.agent,
      targetTable: approval.targetTable,
      originalSql: approval.originalSql,
      executedSql: approval.currentSql,
      edited: approval.edited,
      decision: 'DENIED',
      risk: approval.sanitizer?.risk || 'SAFE',
      rowCount: 0,
      reason,
    });

    this.handoffState = {
      activeNode: 'gate_denied',
      agentLabel: approval.agentKey,
      gateStatus: 'DENIED',
    };

    return this.getState();
  }

  /**
   * Kill Switch / Panic Freeze: halts agent loops, rejects all pending items, locks Databricks
   */
  triggerPanicFreeze(requester = 'Admin') {
    this.panicFrozen = true;
    let rejectedCount = 0;

    for (const approval of this.approvals) {
      if (approval.status === 'PENDING') {
        approval.status = 'FROZEN';
        rejectedCount += 1;

        for (const msg of this.messages) {
          if (msg.gateNotice && msg.gateNotice.approvalId === approval.id) {
            msg.gateNotice.status = 'FROZEN';
            msg.gateNotice.text = 'PANIC FREEZE TRIGGERED — Pending query auto-rejected and Databricks gateway locked.';
          }
        }

        this.audit.record({
          requester,
          agent: approval.agent,
          targetTable: approval.targetTable,
          originalSql: approval.originalSql,
          executedSql: approval.currentSql,
          edited: approval.edited,
          decision: 'FROZEN',
          risk: approval.sanitizer?.risk || 'SAFE',
          rowCount: 0,
          reason: 'Auto-rejected by Kill Switch / Panic Freeze',
        });
      }
    }

    this.messages.push({
      id: `MSG-${Date.now()}-SYS`,
      role: 'system',
      severity: 'critical',
      timestamp: new Date().toISOString(),
      content: `KILL SWITCH ENGAGED — Active agent loops halted, ${rejectedCount} pending queue item(s) rejected, and Databricks execution locked until manually re-armed.`,
    });

    this.handoffState = {
      activeNode: 'frozen',
      agentLabel: this.selectedAgent,
      gateStatus: 'LOCKED',
    };

    return this.getState();
  }

  rearmSystem() {
    this.panicFrozen = false;
    this.messages.push({
      id: `MSG-${Date.now()}-SYS`,
      role: 'system',
      severity: 'info',
      timestamp: new Date().toISOString(),
      content: 'BASTION RE-ARMED — Human-in-the-Loop Permission Gate and Read-Only SQL Sanitizer restored.',
    });
    this.handoffState = {
      activeNode: 'idle',
      agentLabel: this.selectedAgent,
      gateStatus: 'ARMED',
    };
    return this.getState();
  }

  updateSettings(patch) {
    if (patch.pii) {
      updatePiiConfig(patch.pii);
    }
    if (patch.adapter) {
      updateAdapterConfig(patch.adapter);
    }
    return this.getState();
  }
}

module.exports = { BastionEngine, PLAYBOOKS };
