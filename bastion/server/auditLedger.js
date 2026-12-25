/**
 * BASTION Tamper-Evident Audit Ledger
 * Each entry is SHA-256 hash-chained to the previous entry's hash.
 * Supports verification and JSON / CSV export.
 */

const crypto = require('crypto');

class AuditLedger {
  constructor() {
    this.entries = [];
  }

  _computeHash(payload, prevHash) {
    return crypto
      .createHash('sha256')
      .update(`${prevHash}|${JSON.stringify(payload)}`)
      .digest('hex');
  }

  record({
    requester = 'Admin',
    agent = '@Rovo Agent',
    targetTable = 'unknown',
    originalSql = '',
    executedSql = '',
    edited = false,
    decision = 'APPROVED',
    risk = 'SAFE',
    rowCount = 0,
    maskedColumns = [],
    reason = '',
    timestamp = new Date().toISOString(),
  }) {
    const prevHash =
      this.entries.length > 0 ? this.entries[this.entries.length - 1].hash : 'GENESIS_0000000000';
    const id = `AUD-${String(this.entries.length + 101).padStart(4, '0')}`;

    const core = {
      id,
      timestamp,
      requester,
      agent,
      targetTable,
      originalSql,
      executedSql: executedSql || originalSql,
      edited: Boolean(edited),
      decision,
      risk,
      rowCount,
      maskedColumns,
      reason,
    };

    const hash = this._computeHash(core, prevHash);
    const entry = {
      ...core,
      prevHash,
      hash,
    };

    this.entries.push(entry);
    return entry;
  }

  list() {
    return [...this.entries].reverse();
  }

  verifyIntegrity() {
    let prevHash = 'GENESIS_0000000000';
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      const { prevHash: storedPrev, hash: storedHash, ...core } = e;
      if (storedPrev !== prevHash) {
        return { valid: false, brokenAtIndex: i, id: e.id };
      }
      const expected = this._computeHash(core, prevHash);
      if (expected !== storedHash) {
        return { valid: false, brokenAtIndex: i, id: e.id };
      }
      prevHash = storedHash;
    }
    return {
      valid: true,
      count: this.entries.length,
      headHash: prevHash,
    };
  }

  toJSON() {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        integrity: this.verifyIntegrity(),
        entries: this.list(),
      },
      null,
      2
    );
  }

  toCSV() {
    const headers = [
      'id',
      'timestamp',
      'requester',
      'agent',
      'targetTable',
      'decision',
      'risk',
      'edited',
      'rowCount',
      'maskedColumns',
      'originalSql',
      'executedSql',
      'reason',
      'hash',
    ];
    const escapeCsv = (val) => {
      const str = String(val ?? '').replace(/\r?\n/g, ' ');
      if (str.includes(',') || str.includes('"')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = this.list().map((e) =>
      headers
        .map((h) => (h === 'maskedColumns' ? escapeCsv((e[h] || []).join(';')) : escapeCsv(e[h])))
        .join(',')
    );

    return [headers.join(','), ...rows].join('\n');
  }
}

module.exports = { AuditLedger };
