import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function normalizeParam(val: unknown): string | number | bigint | Uint8Array | null {
  if (val === undefined || val === null) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  return val as string | number | bigint | Uint8Array;
}

class MockD1PreparedStatement {
  private bound: Array<string | number | bigint | Uint8Array | null> = [];

  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
  ) {}

  bind(...values: unknown[]): MockD1PreparedStatement {
    this.bound = values.map(normalizeParam);
    return this;
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.db.prepare(this.sql);
    const row = stmt.get(...this.bound) as Record<string, unknown> | undefined;
    if (!row) return null;
    const plain = { ...row };
    if (colName) return (plain[colName] as T) ?? null;
    return plain as T;
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean; meta: Record<string, unknown> }> {
    const stmt = this.db.prepare(this.sql);
    const rows = stmt.all(...this.bound) as Array<Record<string, unknown>>;
    return {
      results: rows.map((r) => ({ ...r }) as T),
      success: true,
      meta: { duration: 0, changes: 0, last_row_id: 0 },
    };
  }

  async run(): Promise<{ success: boolean; meta: { changes: number; last_row_id: number } }> {
    const stmt = this.db.prepare(this.sql);
    const res = stmt.run(...this.bound);
    return {
      success: true,
      meta: {
        changes: Number(res.changes || 0),
        last_row_id: Number(res.lastInsertRowid || 0),
      },
    };
  }
}

export function createTestD1Database(): D1Database {
  const sqlite = new DatabaseSync(':memory:');
  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of files) {
    sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
  }

  const wrapper = {
    prepare(sql: string) {
      return new MockD1PreparedStatement(sqlite, sql);
    },
    async batch(statements: MockD1PreparedStatement[]) {
      sqlite.exec('BEGIN');
      try {
        const results = [];
        for (const s of statements) {
          results.push(await s.run());
        }
        sqlite.exec('COMMIT');
        return results;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
  };

  return wrapper as unknown as D1Database;
}

export function createTestKvNamespace(): KVNamespace {
  const store = new Map<string, string>();
  return {
    async get(key: string, type?: string) {
      const val = store.get(key) ?? null;
      if (val && type === 'json') return JSON.parse(val);
      return val;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
  } as unknown as KVNamespace;
}
