/**
 * BASTION Seeded Mock Mode Data & Local Read-Only SQL Sandbox Evaluator
 * Provides immediate interactive experience with zero external credentials.
 */

const JIRA_TICKETS = [
  {
    key: 'PROJ-104',
    summary: 'Enterprise SSO timeout causing checkout drop-offs for Acme Corp',
    priority: 'Blocker',
    status: 'In Progress',
    account_name: 'Acme Corp',
    assignee: 'M. Chen',
    age_days: 9,
    region: 'North America',
  },
  {
    key: 'PROJ-112',
    summary: 'Databricks sync latency >45m on Q4 billing exports for Horizon Health',
    priority: 'Blocker',
    status: 'Escalated',
    account_name: 'Horizon Health',
    assignee: 'S. Patel',
    age_days: 6,
    region: 'North America',
  },
  {
    key: 'PROJ-118',
    summary: 'Webhook retry storm failing invoice reconciliation for Apex Logistics',
    priority: 'High',
    status: 'Open',
    account_name: 'Apex Logistics',
    assignee: 'D. Alvarez',
    age_days: 4,
    region: 'North America',
  },
  {
    key: 'PROJ-125',
    summary: 'Role-based export permissions missing for EMEA finance workspace',
    priority: 'High',
    status: 'In Review',
    account_name: 'Nordic FinTech AB',
    assignee: 'L. Lindqvist',
    age_days: 3,
    region: 'EMEA',
  },
  {
    key: 'PROJ-131',
    summary: 'API rate-limit bursts during peak telemetry ingestion for VeloCloud Systems',
    priority: 'Blocker',
    status: 'Open',
    account_name: 'VeloCloud Systems',
    assignee: 'K. Okafor',
    age_days: 11,
    region: 'North America',
  },
  {
    key: 'PROJ-137',
    summary: 'Audit CSV export truncates unicode characters for Pacific Retail',
    priority: 'Medium',
    status: 'Open',
    account_name: 'Pacific Retail Group',
    assignee: 'T. Sato',
    age_days: 2,
    region: 'APAC',
  },
];

const DATABRICKS_TABLES = {
  'gold_sales.q4_churn_metrics': {
    workspace: 'sales_churn_tables',
    status: 'Protected',
    description: 'Q4 enterprise churn risk scores cross-referenced with open Jira escalations.',
    columns: [
      { name: 'customer_id', type: 'STRING', pii: false },
      { name: 'account_name', type: 'STRING', pii: false },
      { name: 'churn_risk', type: 'DOUBLE', pii: false },
      { name: 'revenue_at_risk', type: 'DOUBLE', pii: false },
      { name: 'jira_ticket_ref', type: 'STRING', pii: false },
      { name: 'region', type: 'STRING', pii: false },
      { name: 'account_email', type: 'STRING', pii: true },
      { name: 'contact_phone', type: 'STRING', pii: true },
    ],
    rows: [
      {
        customer_id: 'CUST-8841',
        account_name: 'Acme Corp',
        churn_risk: 0.91,
        revenue_at_risk: 485000,
        jira_ticket_ref: 'PROJ-104',
        region: 'North America',
        account_email: 'vp.ops@acmecorp.example',
        contact_phone: '415-555-0194',
      },
      {
        customer_id: 'CUST-7204',
        account_name: 'VeloCloud Systems',
        churn_risk: 0.86,
        revenue_at_risk: 360000,
        jira_ticket_ref: 'PROJ-131',
        region: 'North America',
        account_email: 'cto@velocloud.example',
        contact_phone: '206-555-0148',
      },
      {
        customer_id: 'CUST-9102',
        account_name: 'Horizon Health',
        churn_risk: 0.79,
        revenue_at_risk: 295000,
        jira_ticket_ref: 'PROJ-112',
        region: 'North America',
        account_email: 'it.director@horizonhealth.example',
        contact_phone: '312-555-0172',
      },
      {
        customer_id: 'CUST-6638',
        account_name: 'Apex Logistics',
        churn_risk: 0.71,
        revenue_at_risk: 210000,
        jira_ticket_ref: 'PROJ-118',
        region: 'North America',
        account_email: 'platform@apexlogistics.example',
        contact_phone: '646-555-0119',
      },
      {
        customer_id: 'CUST-5519',
        account_name: 'Nordic FinTech AB',
        churn_risk: 0.68,
        revenue_at_risk: 185000,
        jira_ticket_ref: 'PROJ-125',
        region: 'EMEA',
        account_email: 'security@nordicfintech.example',
        contact_phone: '+46-8-555-0183',
      },
      {
        customer_id: 'CUST-4490',
        account_name: 'Pacific Retail Group',
        churn_risk: 0.42,
        revenue_at_risk: 95000,
        jira_ticket_ref: 'PROJ-137',
        region: 'APAC',
        account_email: 'data@pacificretail.example',
        contact_phone: '+81-3-5555-0102',
      },
    ],
  },
  'prod_gold.analytics': {
    workspace: 'prod_gold_analytics',
    status: 'Connected',
    description: 'Executive ARR, NRR, and active usage telemetry across enterprise segments.',
    columns: [
      { name: 'customer_id', type: 'STRING', pii: false },
      { name: 'segment', type: 'STRING', pii: false },
      { name: 'arr_usd', type: 'DOUBLE', pii: false },
      { name: 'nrr_pct', type: 'DOUBLE', pii: false },
      { name: 'weekly_active_seats', type: 'INT', pii: false },
      { name: 'csm_email', type: 'STRING', pii: true },
    ],
    rows: [
      {
        customer_id: 'CUST-8841',
        segment: 'Enterprise',
        arr_usd: 485000,
        nrr_pct: 108.4,
        weekly_active_seats: 1420,
        csm_email: 'elena.vance@company.example',
      },
      {
        customer_id: 'CUST-7204',
        segment: 'Enterprise',
        arr_usd: 360000,
        nrr_pct: 112.0,
        weekly_active_seats: 980,
        csm_email: 'marcus.reed@company.example',
      },
      {
        customer_id: 'CUST-9102',
        segment: 'Healthcare',
        arr_usd: 295000,
        nrr_pct: 101.2,
        weekly_active_seats: 740,
        csm_email: 'elena.vance@company.example',
      },
      {
        customer_id: 'CUST-6638',
        segment: 'Mid-Market',
        arr_usd: 210000,
        nrr_pct: 96.5,
        weekly_active_seats: 510,
        csm_email: 'priya.nair@company.example',
      },
      {
        customer_id: 'CUST-5519',
        segment: 'FinTech',
        arr_usd: 185000,
        nrr_pct: 119.3,
        weekly_active_seats: 615,
        csm_email: 'jonas.berg@company.example',
      },
    ],
  },
  jira_sync_lakehouse: {
    workspace: 'jira_sync_lakehouse',
    status: 'Secure',
    description: 'Near-real-time lakehouse mirror of Jira blockers, SLA breach timers, and escalation owners.',
    columns: [
      { name: 'ticket_key', type: 'STRING', pii: false },
      { name: 'account_name', type: 'STRING', pii: false },
      { name: 'priority', type: 'STRING', pii: false },
      { name: 'status', type: 'STRING', pii: false },
      { name: 'sla_hours_remaining', type: 'INT', pii: false },
      { name: 'owner_email', type: 'STRING', pii: true },
    ],
    rows: [
      {
        ticket_key: 'PROJ-104',
        account_name: 'Acme Corp',
        priority: 'Blocker',
        status: 'In Progress',
        sla_hours_remaining: -6,
        owner_email: 'm.chen@company.example',
      },
      {
        ticket_key: 'PROJ-112',
        account_name: 'Horizon Health',
        priority: 'Blocker',
        status: 'Escalated',
        sla_hours_remaining: 2,
        owner_email: 's.patel@company.example',
      },
      {
        ticket_key: 'PROJ-131',
        account_name: 'VeloCloud Systems',
        priority: 'Blocker',
        status: 'Open',
        sla_hours_remaining: -14,
        owner_email: 'k.okafor@company.example',
      },
      {
        ticket_key: 'PROJ-118',
        account_name: 'Apex Logistics',
        priority: 'High',
        status: 'Open',
        sla_hours_remaining: 18,
        owner_email: 'd.alvarez@company.example',
      },
      {
        ticket_key: 'PROJ-125',
        account_name: 'Nordic FinTech AB',
        priority: 'High',
        status: 'In Review',
        sla_hours_remaining: 26,
        owner_email: 'l.lindqvist@company.example',
      },
    ],
  },
};

const WORKSPACE_LIST = [
  {
    id: 'prod_gold_analytics',
    name: 'prod_gold_analytics',
    table: 'prod_gold.analytics',
    status: 'Connected',
    color: 'emerald',
    icon: 'stack',
  },
  {
    id: 'sales_churn_tables',
    name: 'sales_churn_tables',
    table: 'gold_sales.q4_churn_metrics',
    status: 'Protected',
    color: 'emerald',
    icon: 'stack',
  },
  {
    id: 'jira_sync_lakehouse',
    name: 'jira_sync_lakehouse',
    table: 'jira_sync_lakehouse',
    status: 'Secure',
    color: 'emerald',
    icon: 'diamond',
  },
];

/**
 * Lightweight deterministic read-only SQL evaluator for Mock Mode.
 * Supports SELECT col1, col2 / SELECT * / COUNT(*), simple WHERE predicates, ORDER BY, LIMIT.
 */
function executeMockQuery(sql) {
  const start = Date.now();
  const tableMatch = sql.match(/\bFROM\s+([a-zA-Z0-9_.\-`"]+)/i);
  const rawTable = tableMatch ? tableMatch[1].replace(/[`"]/g, '') : 'gold_sales.q4_churn_metrics';

  // Alias resolution for convenience
  const tableAliases = {
    'prod_gold_analytics': 'prod_gold.analytics',
    'sales_churn_tables': 'gold_sales.q4_churn_metrics',
  };
  const resolvedTable = tableAliases[rawTable] || rawTable;
  const tableObj = DATABRICKS_TABLES[resolvedTable] || DATABRICKS_TABLES['gold_sales.q4_churn_metrics'];

  let rows = tableObj.rows.map((r) => ({ ...r }));

  // Simple WHERE filtering (supports AND-separated comparisons: >, >=, <, <=, =, !=)
  const whereMatch = sql.match(/\bWHERE\s+([\s\S]+?)(?:\bGROUP\s+BY\b|\bORDER\s+BY\b|\bLIMIT\b|;|$)/i);
  if (whereMatch) {
    const clauses = whereMatch[1].split(/\bAND\b/i).map((c) => c.trim());
    for (const clause of clauses) {
      const m = clause.match(/^([a-zA-Z0-9_]+)\s*(=|!=|<>|>=|<=|>|<)\s*(.+)$/);
      if (!m) continue;
      const [, col, op, rawVal] = m;
      const cleanedVal = rawVal.trim().replace(/^['"]|['"]$/g, '');
      const numVal = Number(cleanedVal);
      const isNum = !Number.isNaN(numVal) && cleanedVal !== '';

      rows = rows.filter((row) => {
        if (!(col in row)) return true;
        const cell = row[col];
        if (op === '=') return isNum ? Number(cell) === numVal : String(cell).toLowerCase() === cleanedVal.toLowerCase();
        if (op === '!=' || op === '<>') return isNum ? Number(cell) !== numVal : String(cell).toLowerCase() !== cleanedVal.toLowerCase();
        if (op === '>') return Number(cell) > numVal;
        if (op === '>=') return Number(cell) >= numVal;
        if (op === '<') return Number(cell) < numVal;
        if (op === '<=') return Number(cell) <= numVal;
        return true;
      });
    }
  }

  // ORDER BY
  const orderMatch = sql.match(/\bORDER\s+BY\s+([a-zA-Z0-9_]+)(?:\s+(ASC|DESC))?/i);
  if (orderMatch) {
    const [, col, dirRaw] = orderMatch;
    const dir = (dirRaw || 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
    rows.sort((a, b) => {
      const va = a[col];
      const vb = b[col];
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va ?? '').localeCompare(String(vb ?? '')) * dir;
    });
  }

  // LIMIT
  const limitMatch = sql.match(/\bLIMIT\s+(\d+)/i);
  const limit = limitMatch ? Math.min(parseInt(limitMatch[1], 10), 100) : 100;

  // SELECT projection or COUNT(*)
  const selectMatch = sql.match(/SELECT\s+([\s\S]+?)\s+FROM\s+/i);
  const selectPart = selectMatch ? selectMatch[1].trim() : '*';

  if (/COUNT\s*\(\s*\*\s*\)/i.test(selectPart)) {
    return {
      table: resolvedTable,
      rows: [{ total_rows: rows.length }],
      executionMs: Math.max(18, Date.now() - start + 340),
    };
  }

  rows = rows.slice(0, limit);

  if (selectPart !== '*') {
    const cols = selectPart
      .split(',')
      .map((c) => c.trim().split(/\s+AS\s+/i)[0].trim())
      .filter(Boolean);
    rows = rows.map((row) => {
      const projected = {};
      for (const col of cols) {
        if (col in row) {
          projected[col] = row[col];
        }
      }
      return Object.keys(projected).length > 0 ? projected : row;
    });
  }

  return {
    table: resolvedTable,
    rows,
    executionMs: Math.max(24, Date.now() - start + 370),
  };
}

module.exports = {
  JIRA_TICKETS,
  DATABRICKS_TABLES,
  WORKSPACE_LIST,
  executeMockQuery,
};
