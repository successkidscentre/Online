require('dotenv').config();
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
(async () => {
  const username = process.env.SUPERADMIN_ID || 'superadmin';
  const password = process.env.SUPERADMIN_PASSWORD;
  if (!password || password === 'replace-this-before-first-run') {
    throw new Error('Set a strong SUPERADMIN_PASSWORD in .env before seeding.');
  }
  const hash = await bcrypt.hash(password, 12);
  await pool.query(
    `INSERT INTO users(username,password_hash,full_name,role,must_change_password)
     VALUES($1,$2,$3,'superadmin',TRUE)
     ON CONFLICT(username) DO NOTHING`,
    [username, hash, 'Success Kids Centre Super Administrator']
  );
  console.log(`Superadmin account prepared: ${username}`);
  await pool.end();
})().catch(e => { console.error(e); process.exit(1); });
