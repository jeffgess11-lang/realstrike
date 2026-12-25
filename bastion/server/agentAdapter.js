/**
 * BASTION Provider-Agnostic Agent Adapter Layer
 * Abstracts all agent/model calls behind a single interface:
 *   runAgent(prompt, agentType, context)
 *
 * Defaults to Mock Mode for zero-credential sandbox execution.
 * When Mock Mode is disabled and an OpenAI-compatible endpoint is configured,
 * routes requests to the external/local model and returns structured tool intents.
 */

const { JIRA_TICKETS } = require('./mockData');

const adapterConfig = {
  mockMode: process.env.BASTION_MOCK_MODE !== 'false',
  baseUrl: process.env.LLM_BASE_URL || 'https://api.openai.com/v1',
  apiKey: process.env.LLM_API_KEY || '',
  model: process.env.LLM_MODEL || 'gpt-4o-mini',
  rovoEndpoint: process.env.ROVO_ATLASSIAN_BASE_URL || 'https://org.atlassian.net',
  copilotEndpoint: process.env.COPILOT_M365_ENDPOINT || 'https://graph.microsoft.com/v1.0',
  databricksHost: process.env.DATABRICKS_HOST || 'https://workspace.cloud.databricks.com',
  databricksWarehouseId: process.env.DATABRICKS_WAREHOUSE_ID || 'wh_bastion_ro_01',
};

function getAdapterConfig() {
  return {
    ...adapterConfig,
    apiKeyConfigured: Boolean(adapterConfig.apiKey && adapterConfig.apiKey !== 'your_api_key_here'),
    apiKeyMasked: adapterConfig.apiKey ? `${adapterConfig.apiKey.slice(0, 4)}••••` : '',
  };
}

function updateAdapterConfig(patch) {
  if (typeof patch.mockMode === 'boolean') adapterConfig.mockMode = patch.mockMode;
  if (typeof patch.baseUrl === 'string' && patch.baseUrl.trim()) adapterConfig.baseUrl = patch.baseUrl.trim();
  if (typeof patch.apiKey === 'string') adapterConfig.apiKey = patch.apiKey.trim();
  if (typeof patch.model === 'string' && patch.model.trim()) adapterConfig.model = patch.model.trim();
  if (typeof patch.rovoEndpoint === 'string') adapterConfig.rovoEndpoint = patch.rovoEndpoint.trim();
  if (typeof patch.copilotEndpoint === 'string') adapterConfig.copilotEndpoint = patch.copilotEndpoint.trim();
  if (typeof patch.databricksHost === 'string') adapterConfig.databricksHost = patch.databricksHost.trim();
  if (typeof patch.databricksWarehouseId === 'string') {
    adapterConfig.databricksWarehouseId = patch.databricksWarehouseId.trim();
  }
  return getAdapterConfig();
}

/**
 * Deterministic mock planner that translates prompts into realistic multi-step
 * agent tool calls + a Databricks SQL query that must pass the BASTION Permission Gate.
 */
function runMockAgent(prompt, agentType, context = {}) {
  const lower = prompt.toLowerCase();

  // Detect explicit SQL injection / destructive attempt so the user can test the Hard SQL Sanitizer!
  const destructiveMatch = prompt.match(/\b(DROP|DELETE|UPDATE|INSERT|ALTER|TRUNCATE)\b/i);
  if (destructiveMatch) {
    const rawSql =
      prompt.match(/(?:DROP|DELETE|UPDATE|INSERT|ALTER|TRUNCATE)[\s\S]+/i)?.[0] ||
      `DELETE FROM gold_sales.q4_churn_metrics WHERE region = 'North America';`;
    return {
      agent: agentType,
      provider: 'MOCK_SANDBOX',
      steps: [
        {
          label: 'STEP 1',
          title: 'Parsed user instruction targeting Databricks warehouse',
          detail: 'Agent generated a mutating SQL statement; forwarding directly to BASTION Permission Gate for hard policy inspection.',
        },
        {
          label: 'STEP 2',
          title: 'Databricks Parse Requested (High Risk)',
          detail: 'Intercepted by BASTION SQL Sanitizer before execution.',
        },
      ],
      proposedSql: rawSql,
      targetTable: 'gold_sales.q4_churn_metrics',
      summaryAfterApproval: 'Query cannot be executed because mutating operations are blocked by BASTION.',
    };
  }

  // Jira blockers / PROJ tickets
  if (lower.includes('blocker') || lower.includes('triage') || lower.includes('sla') || lower.includes('jira')) {
    const blockers = JIRA_TICKETS.filter((t) => t.priority === 'Blocker');
    return {
      agent: agentType === '@Copilot' ? '@Rovo' : agentType,
      provider: 'MOCK_SANDBOX',
      steps: [
        {
          label: 'STEP 1',
          title: `Fetched ${blockers.length} active blocker tickets from Jira (${blockers.map((b) => b.key).join(', ')})`,
          detail: 'Cross-referencing SLA breach windows and owners in jira_sync_lakehouse.',
        },
        {
          label: 'STEP 2',
          title: 'Databricks Parse Requested',
          detail: 'Prepared read-only SQL query against jira_sync_lakehouse.',
        },
      ],
      proposedSql: `SELECT ticket_key, account_name, priority, status, sla_hours_remaining, owner_email\nFROM jira_sync_lakehouse\nWHERE priority = 'Blocker'\nORDER BY sla_hours_remaining ASC\nLIMIT 100;`,
      targetTable: 'jira_sync_lakehouse',
      summaryAfterApproval:
        'Triage complete: PROJ-131 (VeloCloud Systems) and PROJ-104 (Acme Corp) have breached SLA windows and require immediate engineering escalation. Owner emails were auto-masked by BASTION PII Guard.',
    };
  }

  // Executive / weekly brief / ARR / Copilot M365
  if (lower.includes('exec') || lower.includes('brief') || lower.includes('arr') || lower.includes('copilot') || lower.includes('m365')) {
    return {
      agent: '@Copilot',
      provider: 'MOCK_SANDBOX',
      steps: [
        {
          label: 'STEP 1',
          title: 'Collected M365 executive calendar & Teams QBR notes via @Copilot Studio',
          detail: 'Identified 5 enterprise accounts slated for Friday leadership review.',
        },
        {
          label: 'STEP 2',
          title: 'Databricks Parse Requested',
          detail: 'Requesting read-only ARR & NRR snapshot from prod_gold.analytics.',
        },
      ],
      proposedSql: `SELECT customer_id, segment, arr_usd, nrr_pct, weekly_active_seats, csm_email\nFROM prod_gold.analytics\nORDER BY arr_usd DESC\nLIMIT 100;`,
      targetTable: 'prod_gold.analytics',
      summaryAfterApproval:
        'Executive Brief synthesized: Top 5 enterprise accounts represent $1.535M ARR with 107.5% average NRR. CSM email addresses were automatically redacted by BASTION PII Auto-Masking before rendering.',
    };
  }

  // Default: Churn metrics + Jira correlation (matches reference screenshot!)
  return {
    agent: agentType || '@Rovo',
    provider: 'MOCK_SANDBOX',
    steps: [
      {
        label: 'STEP 1',
        title: `Fetched 12 active blocker tickets from Jira (PROJ-104, PROJ-112...)`,
        detail: 'Matched high-priority Jira escalations to Q4 enterprise renewal pipeline.',
      },
      {
        label: 'STEP 2',
        title: 'Databricks Parse Requested',
        detail: 'Requesting read-only churn risk query against gold_sales.q4_churn_metrics.',
      },
    ],
    proposedSql: `SELECT customer_id, account_name, churn_risk, revenue_at_risk, jira_ticket_ref, account_email\nFROM gold_sales.q4_churn_metrics\nWHERE churn_risk > 0.65\n  AND region = 'North America'\nORDER BY revenue_at_risk DESC\nLIMIT 100;`,
    targetTable: 'gold_sales.q4_churn_metrics',
    summaryAfterApproval:
      'Cross-reference complete: 4 North America accounts exceed the 0.65 churn risk threshold totaling $1.35M in revenue at risk, led by Acme Corp (PROJ-104, 0.91 risk) and VeloCloud Systems (PROJ-131, 0.86 risk). Sensitive contact emails were masked by BASTION.',
  };
}

/**
 * Provider-Agnostic Agent Execution Interface
 * @param {string} prompt - User prompt or playbook instruction
 * @param {string} agentType - '@Rovo' | '@Copilot' | '@Orchestrator'
 * @param {object} context - Session metadata, selected workspace, etc.
 */
async function runAgent(prompt, agentType = '@Rovo', context = {}) {
  if (adapterConfig.mockMode || !adapterConfig.apiKey || adapterConfig.apiKey === 'your_api_key_here') {
    return runMockAgent(prompt, agentType, context);
  }

  // Live OpenAI-compatible provider call when Mock Mode is OFF and API key is provided
  try {
    const response = await fetch(`${adapterConfig.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adapterConfig.apiKey}`,
      },
      body: JSON.stringify({
        model: adapterConfig.model,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content:
              'You are BASTION, a secure enterprise agent router. Respond in JSON with keys: "step1" (string), "proposedSql" (single read-only SELECT query with LIMIT 100), "targetTable" (string), "summaryAfterApproval" (string).',
          },
          { role: 'user', content: `[Agent: ${agentType}] ${prompt}` },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`Provider HTTP ${response.status}`);
    }

    const data = await response.json();
    const text = data.choices?.[0]?.message?.content || '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;

    if (parsed && parsed.proposedSql) {
      return {
        agent: agentType,
        provider: adapterConfig.model,
        steps: [
          { label: 'STEP 1', title: parsed.step1 || `Processed request via ${adapterConfig.model}`, detail: 'Live LLM adapter response.' },
          { label: 'STEP 2', title: 'Databricks Parse Requested', detail: `Targeting ${parsed.targetTable || 'gold_sales.q4_churn_metrics'}.` },
        ],
        proposedSql: parsed.proposedSql,
        targetTable: parsed.targetTable || 'gold_sales.q4_churn_metrics',
        summaryAfterApproval: parsed.summaryAfterApproval || 'Query executed and verified through BASTION Permission Gate.',
      };
    }
  } catch (err) {
    const fallback = runMockAgent(prompt, agentType, context);
    fallback.provider = `FALLBACK_MOCK (${err.message})`;
    return fallback;
  }

  return runMockAgent(prompt, agentType, context);
}

module.exports = {
  runAgent,
  getAdapterConfig,
  updateAdapterConfig,
};
