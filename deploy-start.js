require('dotenv').config();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');

(async () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('Set JWT_SECRET to at least 32 characters.');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  try {
    const schema = fs.readFileSync(path.join(__dirname, 'db', 'schema.sql'), 'utf8');
    await pool.query(schema);
    const username = process.env.SUPERADMIN_ID || 'superadmin';
    const password = process.env.SUPERADMIN_PASSWORD;
    if (!password || password.length < 12) throw new Error('Set SUPERADMIN_PASSWORD to at least 12 characters.');
    const existing = await pool.query('SELECT id FROM users WHERE username=$1', [username]);
    if (!existing.rowCount) {
      await pool.query('INSERT INTO users(username,password_hash,full_name,role,must_change_password) VALUES($1,$2,$3,\'superadmin\',TRUE)', [username, await bcrypt.hash(password, 12), process.env.SUPERADMIN_NAME || 'Success Kids Centre Super Administrator']);
      console.log('Initial Super Admin created.');
    } else if (process.env.RESET_SUPERADMIN_PASSWORD === 'true') {
      await pool.query(
        'UPDATE users SET password_hash=$1, must_change_password=TRUE, active=TRUE WHERE username=$2',
        [await bcrypt.hash(password, 12), username]
      );
      console.log('Existing Super Admin password reset successfully. Remove RESET_SUPERADMIN_PASSWORD from Render now.');
    } else {
      console.log('Existing Super Admin retained; password was not changed.');
    }
  } finally { await pool.end(); }
  require('./server');
})().catch(err => { console.error('Startup failed:', err.message); process.exit(1); });
