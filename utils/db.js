const bcrypt = require('bcryptjs');
const { Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_VacFW7i2yzHm@ep-wispy-violet-a4wrqtug-pooler.us-east-1.aws.neon.tech/roy?sslmode=require';

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function query(text, params = []) {
  try {
    const result = await pool.query(text, params);
    return { rows: result.rows || [] };
  } catch (error) {
    console.error('Database query error:', error);
    throw error;
  }
}

async function seedAdminUser() {
  try {
    const adminEmail = 'antor@fluffivo.com';
    const adminPassword = 'kemonaco';
    const adminName = 'Admin';

    const existing = await query('SELECT id FROM users WHERE email = $1', [adminEmail]);
    
    if (existing.rows.length === 0) {
      const passwordHash = await bcrypt.hash(adminPassword, 10);
      await query(
        `INSERT INTO users (email, password_hash, name, avatar, role, is_creator, is_verified) 
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [adminEmail, passwordHash, adminName, 0, 'admin', true, true]
      );
      console.log('Admin user created: antor@fluffivo.com');
    } else {
      await query(
        `UPDATE users SET role = 'admin', is_creator = true, is_verified = true WHERE email = $1`,
        [adminEmail]
      );
      console.log('Admin user exists, ensured admin role: antor@fluffivo.com');
    }
  } catch (error) {
    console.error('Error seeding admin user:', error);
  }
}

module.exports = { query, seedAdminUser };
