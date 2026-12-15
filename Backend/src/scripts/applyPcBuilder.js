// Additive, idempotent helper for local SQL-import databases without migration history.
require('dotenv').config({ quiet: true });
const mysql = require('mysql2/promise');
async function main() {
  const url = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
  const host = url?.hostname || process.env.DB_HOST || 'localhost';
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) throw new Error('Local databases only; use the reviewed migration for deployment.');
  const db = await mysql.createConnection({ host, port: Number(url?.port || process.env.DB_PORT) || 3306, user: url ? decodeURIComponent(url.username) : process.env.DB_USER || 'root', password: url ? decodeURIComponent(url.password) : process.env.DB_PASSWORD || '', database: url ? url.pathname.slice(1) : process.env.DB_NAME || 'geark_db' });
  try {
    for (const [table, column] of [['carts', 'pc_build'], ['orders', 'pc_build_snapshot']]) {
      const [rows] = await db.execute('SELECT COLUMN_NAME, DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [table]);
      if (!rows.length) throw new Error(`Missing table: ${table}`);
      const existing = rows.find(r => r.COLUMN_NAME === column);
      if (existing && existing.DATA_TYPE !== 'longtext') throw new Error(`Unexpected type for ${table}.${column}`);
      if (!existing) { await db.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` LONGTEXT NULL`); console.log(`Added nullable ${table}.${column}`); }
      else console.log(`${table}.${column} already exists`);
    }
  } finally { await db.end(); }
}
main().catch(e => { console.error('PC builder upgrade failed:', e.code || e.message); process.exitCode = 1; });
