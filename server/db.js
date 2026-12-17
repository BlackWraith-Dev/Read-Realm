const path = require('path');
const { Pool } = require('pg');
const dotenv = require('dotenv');

// Load server/.env regardless of working directory
dotenv.config({ path: path.join(__dirname, '.env') });

if (!process.env.DATABASE_URL) {
  console.warn(
    '[ReadRealm DB] Warning: DATABASE_URL is not set. Create server/.env from server/.env.example.'
  );
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

pool.on('error', (err) => {
  console.error('[ReadRealm DB] Unexpected error on idle PostgreSQL client:', err.message);
});

/**
 * Execute a parameterized SQL query using the shared pool.
 * @param {string} text
 * @param {Array<unknown>} [params]
 */
function query(text, params) {
  return pool.query(text, params);
}

/**
 * Execute an async callback inside a PostgreSQL transaction.
 * Automatically commits on success and rolls back on failure.
 * @template T
 * @param {(client: import('pg').PoolClient) => Promise<T>} callback
 * @returns {Promise<T>}
 */
async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error('[ReadRealm DB] Rollback failed:', rollbackErr.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  query,
  withTransaction
};
