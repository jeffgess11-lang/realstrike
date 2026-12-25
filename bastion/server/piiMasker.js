/**
 * BASTION PII / Sensitive Column Auto-Masking Post-Processor
 * Masks configured sensitive columns in query result rows before sending to UI.
 */

const DEFAULT_PII_COLUMNS = (
  process.env.BASTION_PII_COLUMNS || 'email,phone,ssn,salary,token,api_key,password'
)
  .split(',')
  .map((c) => c.trim().toLowerCase())
  .filter(Boolean);

let activePiiColumns = new Set(DEFAULT_PII_COLUMNS);
let piiMaskingEnabled = true;

function getPiiConfig() {
  return {
    enabled: piiMaskingEnabled,
    columns: Array.from(activePiiColumns),
  };
}

function updatePiiConfig({ enabled, columns }) {
  if (typeof enabled === 'boolean') {
    piiMaskingEnabled = enabled;
  }
  if (Array.isArray(columns)) {
    activePiiColumns = new Set(
      columns.map((c) => String(c).trim().toLowerCase()).filter(Boolean)
    );
  }
  return getPiiConfig();
}

function isSensitiveColumn(colName) {
  const lower = String(colName).toLowerCase();
  for (const sensitive of activePiiColumns) {
    if (lower === sensitive || lower.includes(sensitive)) {
      return sensitive;
    }
  }
  return null;
}

function maskValue(value, kind) {
  if (value === null || value === undefined) return value;
  const str = String(value);

  if (kind === 'email' && str.includes('@')) {
    const [user, domain] = str.split('@');
    const prefix = user.slice(0, 2);
    return `${prefix}***@${domain}`;
  }
  if (kind === 'phone') {
    const digits = str.replace(/\D/g, '');
    const last4 = digits.slice(-4) || '****';
    return `***-***-${last4}`;
  }
  if (kind === 'ssn') {
    return '***-**-****';
  }
  if (kind === 'salary') {
    return '[MASKED_COMP]';
  }
  if (kind === 'token' || kind === 'api_key' || kind === 'password') {
    return '[REDACTED_SECRET]';
  }
  return '••••••••';
}

function maskRows(rows) {
  if (!Array.isArray(rows) || !piiMaskingEnabled) {
    return { rows: rows || [], maskedColumns: [] };
  }

  const maskedColsSet = new Set();
  const maskedRows = rows.map((row) => {
    const out = {};
    for (const [key, val] of Object.entries(row)) {
      const matchKind = isSensitiveColumn(key);
      if (matchKind) {
        maskedColsSet.add(key);
        out[key] = maskValue(val, matchKind);
      } else {
        out[key] = val;
      }
    }
    return out;
  });

  return {
    rows: maskedRows,
    maskedColumns: Array.from(maskedColsSet),
  };
}

module.exports = {
  getPiiConfig,
  updatePiiConfig,
  maskRows,
  isSensitiveColumn,
};
