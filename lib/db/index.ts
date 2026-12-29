// ============================================================================
// lib/db/index.ts — Dual-Mode Database Adapter (PGlite WASM / node-postgres)
// ============================================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import { shouldRunCatalogSeed } from '../utils/timeRange.ts';

export interface QueryResult<T = any> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query<T = any>(sql: string, params?: any[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
  transaction<T>(callback: (tx: DbClient) => Promise<T>): Promise<T>;
}

declare global {
  // eslint-disable-next-line no-var
  var __dbClientInstance: DbClient | undefined;
  // eslint-disable-next-line no-var
  var __dbInitPromise: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var __dbSchemaVersion: number | undefined;
}

export const CURRENT_SCHEMA_VERSION = 8;

let cachedClient: DbClient | undefined = globalThis.__dbClientInstance;

async function createDbClient(): Promise<DbClient> {
  const databaseUrl = process.env.DATABASE_URL;

  // Mode B: Standard PostgreSQL via 'pg' Pool
  if (databaseUrl && !databaseUrl.startsWith('pglite://') && !databaseUrl.startsWith('memory://')) {
    console.log('[DB] Connecting to PostgreSQL via standard pg.Pool...');
    const { Pool } = await import('pg');
    const pool = new Pool({
      connectionString: databaseUrl,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    const client: DbClient = {
      async query<T = any>(sql: string, params?: any[]): Promise<QueryResult<T>> {
        const res = await pool.query(sql, params);
        return {
          rows: res.rows as T[],
          rowCount: res.rowCount ?? res.rows.length,
        };
      },
      async exec(sql: string): Promise<void> {
        await pool.query(sql);
      },
      async transaction<T>(callback: (tx: DbClient) => Promise<T>): Promise<T> {
        const conn = await pool.connect();
        try {
          await conn.query('BEGIN');
          const txClient: DbClient = {
            async query<R = any>(sql: string, params?: any[]): Promise<QueryResult<R>> {
              const res = await conn.query(sql, params);
              return {
                rows: res.rows as R[],
                rowCount: res.rowCount ?? res.rows.length,
              };
            },
            async exec(sql: string): Promise<void> {
              await conn.query(sql);
            },
            async transaction(): Promise<never> {
              throw new Error('Nested transactions are not supported');
            },
          };
          const result = await callback(txClient);
          await conn.query('COMMIT');
          return result;
        } catch (err) {
          await conn.query('ROLLBACK');
          throw err;
        } finally {
          conn.release();
        }
      },
    };

    return client;
  }

  // Mode A: Embedded WebAssembly PostgreSQL 16 via @electric-sql/pglite
  console.log('[DB] Initializing embedded WebAssembly PostgreSQL 16 (@electric-sql/pglite)...');
  const { PGlite } = await import('@electric-sql/pglite');

  const dataDir = process.env.PGLITE_DATA_DIR || './data/pglite_db';
  if (dataDir && !dataDir.startsWith('memory://')) {
    await fs.mkdir(path.resolve(process.cwd(), dataDir), { recursive: true });
  }
  const pglite = new PGlite(dataDir);

  const client: DbClient = {
    async query<T = any>(sql: string, params?: any[]): Promise<QueryResult<T>> {
      const res = await pglite.query<T>(sql, params);
      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      };
    },
    async exec(sql: string): Promise<void> {
      await pglite.exec(sql);
    },
    async transaction<T>(callback: (tx: DbClient) => Promise<T>): Promise<T> {
      return await pglite.transaction(async (tx) => {
        const txClient: DbClient = {
          async query<R = any>(sql: string, params?: any[]): Promise<QueryResult<R>> {
            const res = await tx.query<R>(sql, params);
            return {
              rows: res.rows,
              rowCount: res.affectedRows ?? res.rows.length,
            };
          },
          async exec(sql: string): Promise<void> {
            await tx.exec(sql);
          },
          async transaction(): Promise<never> {
            throw new Error('Nested transactions are not supported');
          },
        };
        return await callback(txClient);
      });
    },
  };

  return client;
}

// Automatic Schema & Seed Initialization on First Boot
async function ensureInitialized(client: DbClient): Promise<void> {
  if (globalThis.__dbInitPromise && globalThis.__dbSchemaVersion === CURRENT_SCHEMA_VERSION) {
    return globalThis.__dbInitPromise;
  }

  globalThis.__dbInitPromise = (async () => {
    try {
      const check = await client.query<{ exists: boolean }>(`
        SELECT EXISTS (
          SELECT FROM information_schema.tables 
          WHERE table_name = 'categories'
        ) as exists;
      `);

      if (!check.rows[0]?.exists) {
        console.log('⚡ [DB] First boot detected: table categories missing.');
        console.log('⚡ [DB] Auto-initializing PostgreSQL 16 schema and seed data...');

        const schemaPath = path.join(process.cwd(), 'lib', 'db', 'schema.sql');
        const schemaSql = await fs.readFile(schemaPath, 'utf-8');
        await client.exec(schemaSql);

        console.log('✅ [DB] Schema initialization completed successfully.');
      }

      // Idempotent incremental migrations for existing databases (PGlite / Postgres)
      await client.exec(`
        CREATE TABLE IF NOT EXISTS _schema_meta (
          key VARCHAR(50) PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS combo_discount DECIMAL(10, 2) NOT NULL DEFAULT 0.00;
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS served_at TIMESTAMPTZ;
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS rating_token UUID DEFAULT gen_random_uuid();
        UPDATE orders SET rating_token = gen_random_uuid() WHERE rating_token IS NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_rating_token ON orders(rating_token);
        ALTER TABLE order_items ADD COLUMN IF NOT EXISTS modifiers JSONB NOT NULL DEFAULT '{"without":[],"extras":[]}'::jsonb;
        ALTER TABLE order_items ADD COLUMN IF NOT EXISTS notes TEXT;
        ALTER TABLE order_items ADD COLUMN IF NOT EXISTS combo_parent_id VARCHAR(100) REFERENCES order_items(id) ON DELETE CASCADE;
        CREATE INDEX IF NOT EXISTS idx_order_items_combo_parent ON order_items(combo_parent_id);
        CREATE TABLE IF NOT EXISTS order_ratings (
          order_id VARCHAR(100) PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
          stars INT NOT NULL CHECK (stars BETWEEN 1 AND 5),
          comment TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS item_ratings (
          id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
          order_id VARCHAR(100) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          order_item_id VARCHAR(100) NOT NULL UNIQUE REFERENCES order_items(id) ON DELETE CASCADE,
          product_id VARCHAR(100) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
          stars INT NOT NULL CHECK (stars BETWEEN 1 AND 5),
          tags JSONB NOT NULL DEFAULT '[]'::jsonb,
          comment TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_item_ratings_product ON item_ratings(product_id);
        ALTER TABLE products ADD COLUMN IF NOT EXISTS unit_cost DECIMAL(10, 2) CHECK (unit_cost >= 0);
        ALTER TABLE order_items ADD COLUMN IF NOT EXISTS unit_cost_snapshot DECIMAL(10, 2) CHECK (unit_cost_snapshot >= 0);
        CREATE TABLE IF NOT EXISTS expenses (
          id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
          category VARCHAR(40) NOT NULL
            CHECK (category IN ('arriendo','nomina','servicios','merma','marketing','insumos_extra','otro')),
          description TEXT NOT NULL,
          amount DECIMAL(10, 2) NOT NULL CHECK (amount > 0),
          expense_date DATE NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
      `);

      // Persistent schema version guard:
      // - On fresh empty DB (`products` count === 0), run seed.sql.
      // - On schema version upgrades (e.g. v6 -> v7) where `products` already has rows,
      //   apply DDL migrations ONLY and NEVER re-run seed.sql so /admin edits survive.
      const metaRes = await client.query<{ value: string }>(
        `SELECT value FROM _schema_meta WHERE key = 'schema_version'`
      );
      const storedVersion = metaRes.rows[0]?.value ?? null;
      const versionNeedsUpdate = shouldRunCatalogSeed(storedVersion, CURRENT_SCHEMA_VERSION);

      if (versionNeedsUpdate) {
        const prodCountRes = await client.query<{ count: string | number }>(
          `SELECT COUNT(*)::int AS count FROM products`
        );
        const existingProductCount = Number(prodCountRes.rows[0]?.count ?? 0);

        if (existingProductCount === 0) {
          const seedPath = path.join(process.cwd(), 'lib', 'db', 'seed.sql');
          const seedSql = await fs.readFile(seedPath, 'utf-8');
          await client.exec(seedSql);
        }

        await client.query(
          `INSERT INTO _schema_meta (key, value, updated_at)
           VALUES ('schema_version', $1, NOW())
           ON CONFLICT (key) DO UPDATE SET
             value = EXCLUDED.value,
             updated_at = NOW()`,
          [String(CURRENT_SCHEMA_VERSION)]
        );
      }

      globalThis.__dbSchemaVersion = CURRENT_SCHEMA_VERSION;
    } catch (err) {
      console.error('❌ [DB] Error during auto-initialization:', err);
      globalThis.__dbInitPromise = undefined;
      globalThis.__dbSchemaVersion = undefined;
      throw err;
    }
  })();

  return globalThis.__dbInitPromise;
}

export async function getDb(): Promise<DbClient> {
  if (!cachedClient) {
    cachedClient = await createDbClient();
    globalThis.__dbClientInstance = cachedClient;
  }
  await ensureInitialized(cachedClient);
  return cachedClient;
}

export const db = {
  getDb,
};
