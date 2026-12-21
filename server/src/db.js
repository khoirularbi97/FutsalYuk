import pg from 'pg';

const { Pool, types } = pg;

// Kembalikan kolom DATE sebagai string 'YYYY-MM-DD' (tanpa geser zona waktu).
types.setTypeParser(1082, (v) => v);

if (!process.env.DATABASE_URL) {
  console.warn('DATABASE_URL belum diisi. Lihat server/.env.example');
}

const needsSsl = /sslmode=require|neon\.tech/.test(process.env.DATABASE_URL || '');

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  max: Number(process.env.PG_POOL_MAX) || 10,
  idleTimeoutMillis: 30_000,
});

export const query = (text, params) => pool.query(text, params);

/** Jalankan fn di dalam satu transaksi. */
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
