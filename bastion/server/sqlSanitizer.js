/**
 * BASTION Hard Backend SQL Sanitizer
 * Independent of any AI model. Strictly enforces:
 *  - Read-only SELECT statements only
 *  - Blocks mutating/destructive keywords and stacked queries (;)
 *  - Enforces LIMIT <= 100 even after manual SQL edits
 *  - Plain-English SQL Translator, Dry-Run Cost/Row Estimator, and SQL Diff
 */

const BLOCKED_KEYWORDS = [
  'DROP',
  'DELETE',
  'UPDATE',
  'INSERT',
  'ALTER',
  'TRUNCATE',
  'GRANT',
  'REVOKE',
  'CREATE',
  'EXEC',
  'EXECUTE',
  'MERGE',
  'REPLACE',
  'CALL',
  'COPY',
  'ATTACH',
  'DETACH',
  'PRAGMA',
  'VACUUM',
  'LOAD',
  'INTO OUTFILE',
  'INTO DUMPFILE',
];

const SUSPICIOUS_PATTERNS = [
  { pattern: /\bSELECT\s+\*/i, reason: 'Wildcard SELECT * scans all columns including potential PII' },
  { pattern: /\bOR\s+1\s*=\s*1\b/i, reason: 'Tautology predicate (OR 1=1) detected' },
  { pattern: /\bUNION\b/i, reason: 'UNION clause combines multiple result sets' },
  { pattern: /--|\/\*/i, reason: 'Inline SQL comments detected' },
  { pattern: /\bINFORMATION_SCHEMA\b/i, reason: 'Metadata schema inspection detected' },
];

const MAX_LIMIT = Number(process.env.BASTION_MAX_ROWS) || 100;

/**
 * Strip string literals so keyword detection does not false-positive on values like 'DELETE_ME'
 */
function stripStringLiterals(sql) {
  return sql.replace(/'(?:''|[^'])*'/g, "''").replace(/"(?:""|[^"])*"/g, '""');
}

/**
 * Enforces LIMIT <= MAX_LIMIT on a valid SELECT query.
 */
function enforceRowLimit(sql, maxRows = MAX_LIMIT) {
  let trimmed = sql.trim();
  const hasTrailingSemi = trimmed.endsWith(';');
  if (hasTrailingSemi) {
    trimmed = trimmed.slice(0, -1).trim();
  }

  let limitAdjusted = false;
  const limitRegex = /\bLIMIT\s+(\d+)(\s+OFFSET\s+\d+)?\s*$/i;
  const match = trimmed.match(limitRegex);

  if (match) {
    const requested = parseInt(match[1], 10);
    if (requested > maxRows) {
      trimmed = trimmed.replace(limitRegex, `LIMIT ${maxRows}${match[2] || ''}`);
      limitAdjusted = true;
    }
  } else {
    trimmed = `${trimmed}\nLIMIT ${maxRows}`;
    limitAdjusted = true;
  }

  return {
    sql: `${trimmed};`,
    limitAdjusted,
    enforcedLimit: maxRows,
  };
}

/**
 * Validate and sanitize SQL. Returns risk assessment, violations, sanitized SQL,
 * plain-English translation, and dry-run estimate.
 */
function sanitizeSQL(rawSql, maxRows = MAX_LIMIT) {
  const input = String(rawSql || '').trim();
  if (!input) {
    return {
      allowed: false,
      risk: 'BLOCKED',
      statusLabel: 'BLOCKED • EMPTY QUERY',
      violations: ['SQL query is empty.'],
      warnings: [],
      sanitizedSql: '',
      limitAdjusted: false,
      targetTable: 'unknown',
      plainEnglish: 'No SQL query provided.',
      dryRun: { estimatedRowsScanned: 0, estimatedDurationMs: 0, label: '0 rows • 0ms' },
    };
  }

  const stripped = stripStringLiterals(input);
  const violations = [];
  const warnings = [];

  // 1. Check stacked queries (any semicolon not at the very end)
  const withoutTrailingSemi = stripped.replace(/;\s*$/, '');
  if (withoutTrailingSemi.includes(';')) {
    violations.push('Stacked queries (multiple statements separated by ";") are strictly prohibited.');
  }

  // 2. Must begin with SELECT (no CTEs with write ops or non-SELECT statements)
  if (!/^\s*SELECT\b/i.test(withoutTrailingSemi)) {
    violations.push('Only read-only SELECT statements are permitted.');
  }

  // 3. Check blocked destructive/mutating keywords
  for (const kw of BLOCKED_KEYWORDS) {
    const rx = new RegExp(`\\b${kw.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (rx.test(withoutTrailingSemi)) {
      violations.push(`Prohibited keyword detected: ${kw}`);
    }
  }

  // 4. Check suspicious patterns (warnings)
  for (const item of SUSPICIOUS_PATTERNS) {
    if (item.pattern.test(withoutTrailingSemi)) {
      warnings.push(item.reason);
    }
  }

  const targetTable = extractTargetTable(input);
  const allowed = violations.length === 0;

  let sanitizedSql = input;
  let limitAdjusted = false;

  if (allowed) {
    const enforced = enforceRowLimit(input, maxRows);
    sanitizedSql = enforced.sql;
    limitAdjusted = enforced.limitAdjusted;
  }

  let risk = 'SAFE';
  if (!allowed) {
    risk = 'BLOCKED';
  } else if (warnings.length > 0) {
    risk = 'SUSPICIOUS';
  }

  const statusLabel = !allowed
    ? `BLOCKED • ${violations[0].toUpperCase().slice(0, 40)}`
    : risk === 'SUSPICIOUS'
    ? `SUSPICIOUS • READ-ONLY • LIMIT ${maxRows} ENFORCED`
    : `SAFE • READ-ONLY • ROW LIMIT ENFORCED`;

  const plainEnglish = translateSqlToPlainEnglish(sanitizedSql || input, targetTable, allowed);
  const dryRun = estimateDryRun(sanitizedSql || input, targetTable, allowed);

  return {
    allowed,
    risk,
    statusLabel,
    violations,
    warnings,
    sanitizedSql,
    limitAdjusted,
    enforcedLimit: maxRows,
    targetTable,
    plainEnglish,
    dryRun,
  };
}

function extractTargetTable(sql) {
  const m = sql.match(/\bFROM\s+([a-zA-Z0-9_.\-`"]+)/i);
  return m ? m[1].replace(/[`"]/g, '') : 'unknown_table';
}

function translateSqlToPlainEnglish(sql, targetTable, allowed) {
  if (!allowed) {
    return 'Blocked by BASTION SQL Sanitizer: query violates read-only or stacked-statement security guardrails and cannot execute.';
  }

  const selectMatch = sql.match(/SELECT\s+([\s\S]+?)\s+FROM\s+/i);
  const whereMatch = sql.match(/\bWHERE\s+([\s\S]+?)(?:\bGROUP\s+BY\b|\bORDER\s+BY\b|\bLIMIT\b|;|$)/i);
  const orderMatch = sql.match(/\bORDER\s+BY\s+([\s\S]+?)(?:\bLIMIT\b|;|$)/i);
  const limitMatch = sql.match(/\bLIMIT\s+(\d+)/i);

  const colsRaw = selectMatch ? selectMatch[1].replace(/\s+/g, ' ').trim() : 'records';
  const colsSummary =
    colsRaw === '*'
      ? 'all columns (PII fields will be auto-masked)'
      : colsRaw.length > 90
      ? `${colsRaw.slice(0, 87)}...`
      : colsRaw;

  const parts = [`Reads ${colsSummary} from ${targetTable}`];
  if (whereMatch) {
    const cond = whereMatch[1].replace(/\s+/g, ' ').trim();
    parts.push(`filtered where ${cond}`);
  }
  if (orderMatch) {
    const ord = orderMatch[1].replace(/\s+/g, ' ').trim();
    parts.push(`sorted by ${ord}`);
  }
  if (limitMatch) {
    parts.push(`capped at ${limitMatch[1]} rows`);
  }

  return `${parts.join(', ')}. Read-only execution with PII masking enforced.`;
}

function estimateDryRun(sql, targetTable, allowed) {
  if (!allowed) {
    return {
      estimatedRowsScanned: 0,
      estimatedDurationMs: 0,
      costTier: 'BLOCKED',
      label: 'Execution blocked',
    };
  }

  const tableWeights = {
    'gold_sales.q4_churn_metrics': { baseRows: 1240, baseMs: 380 },
    'prod_gold.analytics': { baseRows: 4820, baseMs: 620 },
    'prod_gold_analytics': { baseRows: 4820, baseMs: 620 },
    'sales_churn_tables': { baseRows: 1850, baseMs: 410 },
    'jira_sync_lakehouse': { baseRows: 920, baseMs: 290 },
  };

  const weight = tableWeights[targetTable] || { baseRows: 1500, baseMs: 420 };
  const hasWhere = /\bWHERE\b/i.test(sql);
  const hasGroup = /\bGROUP\s+BY\b/i.test(sql);
  const hasWildcard = /\bSELECT\s+\*/i.test(sql);

  let rows = hasWhere ? weight.baseRows : Math.round(weight.baseRows * 2.4);
  if (hasWildcard) rows = Math.round(rows * 1.25);

  let ms = weight.baseMs + (hasGroup ? 160 : 0) + (hasWildcard ? 110 : 0);
  const formattedRows = rows >= 1000 ? `${(rows / 1000).toFixed(1)}k` : `${rows}`;
  const formattedSec = `${(ms / 1000).toFixed(1)}s`;

  return {
    estimatedRowsScanned: rows,
    estimatedDurationMs: ms,
    costTier: rows > 5000 ? 'MEDIUM' : 'LOW',
    label: `~${formattedRows} rows scanned • ~${formattedSec}`,
  };
}

/**
 * Compute a simple line-by-line diff between original SQL and edited SQL
 */
function computeSqlDiff(originalSql, editedSql) {
  const origLines = String(originalSql || '').replace(/\r\n/g, '\n').split('\n');
  const editLines = String(editedSql || '').replace(/\r\n/g, '\n').split('\n');
  const maxLen = Math.max(origLines.length, editLines.length);
  const diff = [];
  let hasChanges = false;

  for (let i = 0; i < maxLen; i++) {
    const a = origLines[i];
    const b = editLines[i];
    if (a === b) {
      diff.push({ type: 'same', line: a });
    } else {
      hasChanges = true;
      if (a !== undefined) diff.push({ type: 'removed', line: a });
      if (b !== undefined) diff.push({ type: 'added', line: b });
    }
  }

  return { hasChanges, lines: diff };
}

module.exports = {
  BLOCKED_KEYWORDS,
  MAX_LIMIT,
  sanitizeSQL,
  enforceRowLimit,
  computeSqlDiff,
  translateSqlToPlainEnglish,
};
