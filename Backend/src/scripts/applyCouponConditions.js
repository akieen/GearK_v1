// Additive upgrade for existing local SQL-import installations without Prisma history.
// Never reset or baseline the database: the legacy initial migration predates its schema.
require('dotenv').config({ quiet: true });
const mysql = require('mysql2/promise');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const url = new URL(process.env.DATABASE_URL);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('This helper only upgrades a local database. Use the reviewed SQL migration for other environments.');
  const connection = await mysql.createConnection({ host: url.hostname, port: Number(url.port) || 3306,
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), database: url.pathname.slice(1), connectTimeout: 5000 });
  try {
    const names = ['min_order_amount', 'max_discount_amount', 'per_user_limit', 'scope_type', 'scope_ids', 'revision'];
    const [rows] = await connection.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coupons'");
    if (!rows.length) throw new Error('Coupons table does not exist');
    const present = names.filter((name) => rows.some((row) => row.COLUMN_NAME === name));
    if (present.length === names.length) { console.log('Coupon condition columns already exist; no changes made.'); return; }
    if (present.length) throw new Error('Partial schema upgrade detected; review it before applying changes.');
    const migration = fs.readFileSync(path.join(__dirname, '../../prisma/migrations/20261203000000_coupon_conditions/migration.sql'), 'utf8');
    await connection.query(migration);
    console.log('Added six coupon condition columns; existing coupons retain unrestricted defaults.');
  } finally { await connection.end(); }
}
main().catch((error) => { console.error('Coupon upgrade failed:', error.code || error.message); process.exitCode = 1; });
