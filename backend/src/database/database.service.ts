import { Injectable, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool, PoolClient, QueryResultRow } from 'pg';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;
  private readonly logger = new Logger(DatabaseService.name);

  constructor(private readonly configService: ConfigService) {
    const connectionString = this.configService.get<string>('DATABASE_URL');
    const useSsl = this.configService.get<string>('DB_SSL', 'true') !== 'false';

    if (!connectionString) {
      this.logger.warn(
        'DATABASE_URL is not set. Database queries will fail until backend/.env is configured.',
      );
    }

    this.pool = new Pool({
      connectionString,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
      max: 10,
      idleTimeoutMillis: 30000,
    });
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const result = await this.pool.query<T>(text, params);
    return result.rows;
  }

  async queryOne<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params: unknown[] = [],
  ): Promise<T | null> {
    const result = await this.pool.query<T>(text, params);
    return result.rows[0] ?? null;
  }

  async transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getNextId(
    table: string,
    column: string,
    client?: PoolClient,
  ): Promise<string> {
    const sql = `
      SELECT (
        COALESCE(
          MAX(CASE WHEN ${column} ~ '^[0-9]+$' THEN ${column}::bigint ELSE 0 END),
          0
        ) + 1
      )::text AS next_id
      FROM ${table}
    `;
    if (client) {
      const res = await client.query<{ next_id: string }>(sql);
      return res.rows[0].next_id;
    }
    const row = await this.queryOne<{ next_id: string }>(sql);
    return row?.next_id ?? '1';
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
