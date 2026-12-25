/**
 * BASTION Automated Security & Workflow Self-Test
 */

const assert = require('assert');
const { sanitizeSQL, computeSqlDiff } = require('./sqlSanitizer');
const { maskRows } = require('./piiMasker');
const { BastionEngine } = require('./workflowEngine');

async function runTests() {
  console.log('Running BASTION security & workflow verification...\n');

  // 1. Hard SQL Sanitizer tests
  const dropTest = sanitizeSQL('DROP TABLE gold_sales.q4_churn_metrics;');
  assert.strictEqual(dropTest.allowed, false, 'DROP must be blocked');
  assert.strictEqual(dropTest.risk, 'BLOCKED');

  const stackedTest = sanitizeSQL('SELECT * FROM prod_gold.analytics; DELETE FROM prod_gold.analytics;');
  assert.strictEqual(stackedTest.allowed, false, 'Stacked queries must be blocked');

  const limitCapTest = sanitizeSQL('SELECT customer_id FROM prod_gold.analytics LIMIT 500;');
  assert.strictEqual(limitCapTest.allowed, true, 'Valid SELECT must be allowed');
  assert.ok(/LIMIT 100;/i.test(limitCapTest.sanitizedSql), 'LIMIT > 100 must be capped to 100');

  const noLimitTest = sanitizeSQL('SELECT customer_id FROM prod_gold.analytics');
  assert.strictEqual(noLimitTest.allowed, true);
  assert.ok(/LIMIT 100;/i.test(noLimitTest.sanitizedSql), 'Missing LIMIT must append LIMIT 100');

  // 2. SQL Diff test
  const diff = computeSqlDiff('SELECT a FROM t LIMIT 100;', 'SELECT a, b FROM t LIMIT 50;');
  assert.strictEqual(diff.hasChanges, true, 'Diff must detect edits');

  // 3. PII Auto-Masking test
  const { rows: masked, maskedColumns } = maskRows([
    { account_name: 'Acme Corp', account_email: 'vp@acmecorp.example', contact_phone: '415-555-0194', ssn: '123-45-6789' },
  ]);
  assert.ok(masked[0].account_email.includes('***@acmecorp.example'), 'Email must be masked');
  assert.ok(masked[0].contact_phone.endsWith('0194') && masked[0].contact_phone.startsWith('***'), 'Phone must be masked');
  assert.strictEqual(masked[0].ssn, '***-**-****', 'SSN must be masked');
  assert.strictEqual(maskedColumns.length, 3);

  // 4. Workflow Engine, Playbooks, Approval, Audit Chain & Kill Switch
  const engine = new BastionEngine();
  let state = engine.getState();
  assert.strictEqual(state.pendingCount, 1, 'Should seed 1 pending approval');
  assert.strictEqual(state.auditLogs.length, 2, 'Should seed 2 historical audit logs');
  assert.strictEqual(state.auditIntegrity.valid, true, 'Seeded audit chain must be valid');

  // Edit SQL and verify LIMIT 100 enforcement
  const seededId = state.activeApproval.id;
  state = engine.editApprovalSql(
    seededId,
    "SELECT customer_id, account_name, account_email FROM gold_sales.q4_churn_metrics WHERE churn_risk > 0.7 LIMIT 999"
  );
  assert.strictEqual(state.activeApproval.edited, true);
  assert.ok(/LIMIT 100;/i.test(state.activeApproval.currentSql), 'Manual edit must still enforce LIMIT 100');

  // Approve & Execute
  state = engine.approveRequest(seededId);
  assert.strictEqual(state.activeApproval.status, 'APPROVED');
  assert.ok(state.activeApproval.result.maskedColumns.includes('account_email'), 'PII column must be masked in results');
  assert.strictEqual(state.auditIntegrity.valid, true, 'Audit chain must remain valid after approval');

  // Playbook execution
  state = await engine.submitPrompt({ prompt: '/blocker-triage' });
  assert.strictEqual(state.pendingCount, 1, 'Playbook must pause at Permission Gate');
  assert.strictEqual(state.activeApproval.targetTable, 'jira_sync_lakehouse');

  // Kill Switch / Panic Freeze
  state = engine.triggerPanicFreeze();
  assert.strictEqual(state.panicFrozen, true);
  assert.strictEqual(state.pendingCount, 0, 'Kill switch must reject all pending items');
  assert.strictEqual(state.auditIntegrity.valid, true, 'Audit chain must remain valid after freeze');

  let blockedDuringFreeze = false;
  try {
    await engine.submitPrompt({ prompt: '/churn-check' });
  } catch (_e) {
    blockedDuringFreeze = true;
  }
  assert.strictEqual(blockedDuringFreeze, true, 'Prompts must be blocked while frozen');

  // Re-arm & verify CSV/JSON export
  state = engine.rearmSystem();
  assert.strictEqual(state.panicFrozen, false);
  const csv = engine.audit.toCSV();
  const json = engine.audit.toJSON();
  assert.ok(csv.includes('FROZEN') && csv.includes('APPROVED'), 'CSV export must include audit decisions');
  assert.ok(JSON.parse(json).integrity.valid, 'JSON export must include valid chain integrity');

  console.log('ALL BASTION SECURITY & WORKFLOW CHECKS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
