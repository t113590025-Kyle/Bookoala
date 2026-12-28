import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service.js';
import { CacheService } from '../cache/cache.module.js';
import type {
  BatchUpdateBookStatusDto,
  CreateBookDto,
  CreateCategoryDto,
  QueryBooksDto,
  UpdateBookDto,
} from './dto/books.dto.js';

export interface CategoryRow {
  category_id: string;
  parent_category_id: string | null;
  category_name: string;
}

export interface CategoryTreeNode {
  category_id: string;
  category_name: string;
  children: CategoryTreeNode[];
}

export interface BookJoinedRow {
  book_id: number;
  publisher_id: number;
  publisher_name: string | null;
  isbn: string;
  title: string;
  price: number;
  status: number;
  quantity: number;
  cover_image: string | null;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
  description: string | null;
  authors: Array<{ author_id: number; name: string }>;
  categories: Array<{
    category_id: number;
    category_name: string;
    parent_category_id: number | null;
    is_primary: number;
    sort_order: number | null;
  }>;
}

@Injectable()
export class BooksService {
  constructor(
    private readonly db: DatabaseService,
    private readonly cache: CacheService,
  ) {}

  async getCategoriesTree() {
    const cacheKey = 'books:categories';
    const cached = this.cache.get<{ flat: CategoryRow[]; tree: CategoryTreeNode[] }>(cacheKey);
    if (cached) return cached;

    const rows = await this.db.query<CategoryRow>(
      'SELECT category_id, parent_category_id, category_name FROM category ORDER BY category_id ASC',
    );

    const buildTree = (parentId: string | null): CategoryTreeNode[] =>
      rows
        .filter((c) => (parentId === null ? !c.parent_category_id : c.parent_category_id === parentId))
        .map((c) => ({
          category_id: c.category_id,
          category_name: c.category_name,
          children: buildTree(c.category_id),
        }));

    const result = {
      flat: rows,
      tree: buildTree(null),
    };
    this.cache.set(cacheKey, result, 120_000);
    return result;
  }

  async getRecommended(limit = 4) {
    const cacheKey = `books:recommended:${limit}`;
    const cached = this.cache.get<{ items: BookJoinedRow[] }>(cacheKey);
    if (cached) return cached;

    const items = await this.db.query<
      BookJoinedRow & {
        avg_rating: number | null;
        review_count: number;
        sold_qty: number;
      }
    >(
      `
      SELECT
        b.*,
        p.publisher_name,
        COALESCE(rev.avg_rating, NULL) AS avg_rating,
        COALESCE(rev.review_count, 0)::int AS review_count,
        COALESCE(sales.sold_qty, 0)::int AS sold_qty,
        COALESCE(
          (
            SELECT json_agg(json_build_object('author_id', a.author_id, 'name', a.name))
            FROM author_book ab
            JOIN author a ON a.author_id = ab.author_id
            WHERE ab.book_id = b.book_id
          ),
          '[]'::json
        ) AS authors,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'category_id', c.category_id,
                'category_name', c.category_name,
                'parent_category_id', c.parent_category_id,
                'is_primary', bc.is_primary,
                'sort_order', bc.sort_order
              ) ORDER BY bc.is_primary DESC, bc.sort_order ASC NULLS LAST
            )
            FROM book_category bc
            JOIN category c ON c.category_id = bc.category_id
            WHERE bc.book_id = b.book_id
          ),
          '[]'::json
        ) AS categories
      FROM book b
      LEFT JOIN publisher p ON p.publisher_id = b.publisher_id
      LEFT JOIN (
        SELECT oi.book_id,
               ROUND(AVG(r.rating)::numeric, 1)::float AS avg_rating,
               COUNT(r.review_id) AS review_count
        FROM review r
        JOIN order_item oi ON oi.order_item_id = r.order_item_id
        GROUP BY oi.book_id
      ) rev ON rev.book_id = b.book_id
      LEFT JOIN (
        SELECT oi.book_id, SUM(oi.quantity) AS sold_qty
        FROM order_item oi
        JOIN orders o ON o.order_id = oi.order_id
        WHERE o.status != 3
        GROUP BY oi.book_id
      ) sales ON sales.book_id = b.book_id
      WHERE b.is_deleted = FALSE AND b.status = 0 AND b.quantity > 0
      ORDER BY
        (COALESCE(rev.avg_rating, 0) * 2 + LEAST(COALESCE(sales.sold_qty, 0), 20) * 0.5 + COALESCE(rev.review_count, 0) * 0.5) DESC,
        b.created_at DESC,
        b.book_id DESC
      LIMIT $1
      `,
      [limit],
    );

    const result = { items };
    this.cache.set(cacheKey, result, 60_000);
    return result;
  }

  async findAll(query: QueryBooksDto) {
    const conditions: string[] = ['b.is_deleted = FALSE'];
    const params: unknown[] = [];

    if (query.q && query.q.trim() !== '') {
      params.push(`%${query.q.trim()}%`);
      const idx = params.length;
      conditions.push(
        `(b.title ILIKE $${idx} OR b.isbn ILIKE $${idx} OR p.publisher_name ILIKE $${idx} OR EXISTS (
          SELECT 1 FROM author_book ab2
          JOIN author a2 ON a2.author_id = ab2.author_id
          WHERE ab2.book_id = b.book_id AND a2.name ILIKE $${idx}
        ))`,
      );
    }

    if (query.categoryId !== undefined) {
      params.push(String(query.categoryId));
      const idx = params.length;
      conditions.push(
        `EXISTS (
          WITH RECURSIVE cat_tree AS (
            SELECT category_id FROM category WHERE category_id = $${idx}
            UNION ALL
            SELECT c.category_id FROM category c
            JOIN cat_tree ct ON c.parent_category_id = ct.category_id
          )
          SELECT 1 FROM book_category bc2
          JOIN cat_tree ct ON ct.category_id = bc2.category_id
          WHERE bc2.book_id = b.book_id
        )`,
      );
    }

    if (query.maxPrice !== undefined) {
      params.push(query.maxPrice);
      conditions.push(`b.price <= $${params.length}`);
    }

    if (query.status !== undefined) {
      params.push(query.status);
      conditions.push(`b.status = $${params.length}`);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    let orderClause = 'ORDER BY b.created_at DESC, b.book_id DESC';
    if (query.sort === 'price_asc') {
      orderClause = 'ORDER BY b.price ASC, b.book_id DESC';
    } else if (query.sort === 'price_desc') {
      orderClause = 'ORDER BY b.price DESC, b.book_id DESC';
    }

    let paginationClause = '';
    if (query.page !== undefined || query.limit !== undefined) {
      const page = query.page ?? 1;
      const limit = query.limit ?? 20;
      const offset = (page - 1) * limit;
      params.push(limit);
      const limitIdx = params.length;
      params.push(offset);
      const offsetIdx = params.length;
      paginationClause = `LIMIT $${limitIdx} OFFSET $${offsetIdx}`;
    }

    const sql = `
      SELECT
        b.*,
        p.publisher_name,
        COALESCE(
          (
            SELECT json_agg(json_build_object('author_id', a.author_id, 'name', a.name))
            FROM author_book ab
            JOIN author a ON a.author_id = ab.author_id
            WHERE ab.book_id = b.book_id
          ),
          '[]'::json
        ) AS authors,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'category_id', c.category_id,
                'category_name', c.category_name,
                'parent_category_id', c.parent_category_id,
                'is_primary', bc.is_primary,
                'sort_order', bc.sort_order
              ) ORDER BY bc.is_primary DESC, bc.sort_order ASC NULLS LAST
            )
            FROM book_category bc
            JOIN category c ON c.category_id = bc.category_id
            WHERE bc.book_id = b.book_id
          ),
          '[]'::json
        ) AS categories
      FROM book b
      LEFT JOIN publisher p ON p.publisher_id = b.publisher_id
      ${whereClause}
      ${orderClause}
      ${paginationClause}
    `;

    const isDefaultQuery =
      !query.q &&
      query.categoryId === undefined &&
      query.maxPrice === undefined &&
      query.status === undefined &&
      !query.sort &&
      query.page === undefined &&
      query.limit === undefined;
    if (isDefaultQuery) {
      const cached = this.cache.get<{ items: BookJoinedRow[] }>('books:all');
      if (cached) return cached;
    }

    const items = await this.db.query<BookJoinedRow>(sql, params);
    const result = { items };
    if (isDefaultQuery) {
      this.cache.set('books:all', result, 60_000);
    }
    return result;
  }

  async findOne(bookId: number) {
    const book = await this.db.queryOne<BookJoinedRow>(
      `
      SELECT
        b.*,
        p.publisher_name,
        COALESCE(
          (
            SELECT json_agg(json_build_object('author_id', a.author_id, 'name', a.name))
            FROM author_book ab
            JOIN author a ON a.author_id = ab.author_id
            WHERE ab.book_id = b.book_id
          ),
          '[]'::json
        ) AS authors,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'category_id', c.category_id,
                'category_name', c.category_name,
                'parent_category_id', c.parent_category_id,
                'is_primary', bc.is_primary,
                'sort_order', bc.sort_order
              ) ORDER BY bc.is_primary DESC, bc.sort_order ASC NULLS LAST
            )
            FROM book_category bc
            JOIN category c ON c.category_id = bc.category_id
            WHERE bc.book_id = b.book_id
          ),
          '[]'::json
        ) AS categories
      FROM book b
      LEFT JOIN publisher p ON p.publisher_id = b.publisher_id
      WHERE b.book_id = $1 AND b.is_deleted = FALSE
      `,
      [bookId],
    );

    if (!book) {
      throw new NotFoundException(`找不到書籍 #${bookId}`);
    }
    return book;
  }

  private async resolvePublisherId(
    client: PoolClient,
    publisherId?: number,
    publisherName?: string,
  ): Promise<string> {
    if (publisherId) {
      return String(publisherId);
    }
    const trimmed = publisherName?.trim();
    if (!trimmed) {
      throw new BadRequestException('請輸入或選擇出版社');
    }

    const existing = await client.query<{ publisher_id: string }>(
      'SELECT publisher_id FROM publisher WHERE LOWER(TRIM(publisher_name)) = LOWER($1) LIMIT 1',
      [trimmed],
    );
    if (existing.rows.length > 0) {
      return existing.rows[0].publisher_id;
    }

    const nextId = await this.db.getNextId('publisher', 'publisher_id', client);
    try {
      await client.query(
        'INSERT INTO publisher (publisher_id, publisher_name, phone_no, email) VALUES ($1, $2, NULL, NULL)',
        [nextId, trimmed],
      );
    } catch {
      await client.query(
        'INSERT INTO publisher (publisher_id, publisher_name, phone_no, email) VALUES ($1, $2, $3, $4)',
        [nextId, trimmed, `pending-${nextId}`, `publisher-${nextId}@bookoala.local`],
      );
    }
    return nextId;
  }

  private async resolveAuthorIds(
    client: PoolClient,
    authorIds?: number[],
    authorNames?: string[],
  ): Promise<string[]> {
    const resolved = new Set<string>((authorIds ?? []).map(String));

    for (const rawName of authorNames ?? []) {
      const trimmed = rawName.trim();
      if (!trimmed) continue;

      const existing = await client.query<{ author_id: string }>(
        'SELECT author_id FROM author WHERE LOWER(TRIM(name)) = LOWER($1) LIMIT 1',
        [trimmed],
      );
      if (existing.rows.length > 0) {
        resolved.add(existing.rows[0].author_id);
      } else {
        const nextId = await this.db.getNextId('author', 'author_id', client);
        await client.query(
          'INSERT INTO author (author_id, name) VALUES ($1, $2)',
          [nextId, trimmed],
        );
        resolved.add(nextId);
      }
    }

    return Array.from(resolved);
  }

  async create(dto: CreateBookDto) {
    const existingIsbn = await this.db.queryOne<{ book_id: number }>(
      'SELECT book_id FROM book WHERE isbn = $1',
      [dto.isbn.trim()],
    );
    if (existingIsbn) {
      throw new ConflictException('此 ISBN 已存在');
    }

    const createdId = await this.db.transaction(async (client) => {
      const resolvedPublisherId = await this.resolvePublisherId(
        client,
        dto.publisher_id,
        dto.publisher_name,
      );
      const nextBookId = await this.db.getNextId('book', 'book_id', client);
      const bookRes = await client.query<{ book_id: number }>(
        `INSERT INTO book (
           book_id, publisher_id, isbn, title, price, status, quantity,
           cover_image, is_deleted, created_at, updated_at, description
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, NOW(), NOW(), $9)
         RETURNING book_id`,
        [
          nextBookId,
          resolvedPublisherId,
          dto.isbn.trim(),
          dto.title.trim(),
          dto.price,
          dto.status ?? (dto.quantity > 0 ? 0 : 1),
          dto.quantity,
          dto.cover_image ?? null,
          dto.description ?? null,
        ],
      );
      const bookId = bookRes.rows[0].book_id;

      const resolvedAuthorIds = await this.resolveAuthorIds(
        client,
        dto.author_ids,
        dto.author_names,
      );
      for (const authorId of resolvedAuthorIds) {
        await client.query(
          'INSERT INTO author_book (author_id, book_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [authorId, String(bookId)],
        );
      }

      if (dto.category_ids?.length) {
        for (let i = 0; i < dto.category_ids.length; i++) {
          await client.query(
            `INSERT INTO book_category (category_id, book_id, is_primary, sort_order, created_at)
             VALUES ($1, $2, $3, $4, NOW()) ON CONFLICT DO NOTHING`,
            [String(dto.category_ids[i]), String(bookId), i === 0 ? 1 : 0, i + 1],
          );
        }
      }

      return bookId;
    });

    this.cache.invalidatePrefix('books:');
    return this.findOne(createdId);
  }

  async update(bookId: number, dto: UpdateBookDto) {
    const existing = await this.db.queryOne<{ book_id: number }>(
      'SELECT book_id FROM book WHERE book_id = $1 AND is_deleted = FALSE',
      [bookId],
    );
    if (!existing) {
      throw new NotFoundException(`找不到書籍 #${bookId}`);
    }

    if (dto.isbn) {
      const isbnConflict = await this.db.queryOne<{ book_id: number }>(
        'SELECT book_id FROM book WHERE isbn = $1 AND book_id != $2',
        [dto.isbn.trim(), bookId],
      );
      if (isbnConflict) {
        throw new ConflictException('此 ISBN 已被其他書籍使用');
      }
    }

    await this.db.transaction(async (client) => {
      let resolvedPublisherId: string | null = null;
      if (dto.publisher_id !== undefined || dto.publisher_name !== undefined) {
        resolvedPublisherId = await this.resolvePublisherId(
          client,
          dto.publisher_id,
          dto.publisher_name,
        );
      }

      await client.query(
        `UPDATE book
         SET publisher_id = COALESCE($1, publisher_id),
             isbn = COALESCE($2, isbn),
             title = COALESCE($3, title),
             price = COALESCE($4, price),
             status = COALESCE($5, status),
             quantity = COALESCE($6, quantity),
             cover_image = COALESCE($7, cover_image),
             description = COALESCE($8, description),
             updated_at = NOW()
         WHERE book_id = $9`,
        [
          resolvedPublisherId,
          dto.isbn?.trim() ?? null,
          dto.title?.trim() ?? null,
          dto.price ?? null,
          dto.status ?? null,
          dto.quantity ?? null,
          dto.cover_image ?? null,
          dto.description ?? null,
          String(bookId),
        ],
      );

      if (dto.author_ids !== undefined || dto.author_names !== undefined) {
        const resolvedAuthorIds = await this.resolveAuthorIds(
          client,
          dto.author_ids,
          dto.author_names,
        );
        await client.query('DELETE FROM author_book WHERE book_id = $1', [
          String(bookId),
        ]);
        for (const authorId of resolvedAuthorIds) {
          await client.query(
            'INSERT INTO author_book (author_id, book_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [authorId, String(bookId)],
          );
        }
      }

      if (dto.category_ids !== undefined) {
        await client.query('DELETE FROM book_category WHERE book_id = $1', [
          String(bookId),
        ]);
        for (let i = 0; i < dto.category_ids.length; i++) {
          await client.query(
            `INSERT INTO book_category (category_id, book_id, is_primary, sort_order, created_at)
             VALUES ($1, $2, $3, $4, NOW()) ON CONFLICT DO NOTHING`,
            [String(dto.category_ids[i]), String(bookId), i === 0 ? 1 : 0, i + 1],
          );
        }
      }
    });

    this.cache.invalidatePrefix('books:');
    return this.findOne(bookId);
  }

  async batchUpdateStatus(dto: BatchUpdateBookStatusDto) {
    const updated = await this.db.query<{ book_id: number }>(
      `UPDATE book
       SET status = $1, updated_at = NOW()
       WHERE book_id = ANY($2::text[]) AND is_deleted = FALSE
       RETURNING book_id`,
      [dto.status, dto.book_ids.map(String)],
    );

    this.cache.invalidatePrefix('books:');
    return {
      updated_count: updated.length,
      book_ids: updated.map((r) => r.book_id),
    };
  }

  async softDelete(bookId: number) {
    const res = await this.db.queryOne<{ book_id: number }>(
      `UPDATE book
       SET is_deleted = TRUE, updated_at = NOW()
       WHERE book_id = $1 AND is_deleted = FALSE
       RETURNING book_id`,
      [bookId],
    );
    if (!res) {
      throw new NotFoundException(`找不到書籍 #${bookId}`);
    }
    this.cache.invalidatePrefix('books:');
    return { deleted: true, book_id: res.book_id };
  }

  async getMetadata() {
    const [publishers, authors, categories] = await Promise.all([
      this.db.query(
        'SELECT publisher_id, publisher_name FROM publisher ORDER BY publisher_id ASC',
      ),
      this.db.query('SELECT author_id, name FROM author ORDER BY author_id ASC'),
      this.db.query(
        'SELECT category_id, parent_category_id, category_name FROM category ORDER BY category_id ASC',
      ),
    ]);
    return { publishers, authors, categories };
  }

  async createCategory(dto: CreateCategoryDto) {
    const trimmed = dto.category_name.trim();
    if (!trimmed) {
      throw new BadRequestException('請輸入分類名稱');
    }

    const existing = await this.db.queryOne<CategoryRow>(
      'SELECT category_id, parent_category_id, category_name FROM category WHERE LOWER(TRIM(category_name)) = LOWER($1)',
      [trimmed],
    );
    if (existing) {
      return { category: existing, created: false };
    }

    const nextId = await this.db.getNextId('category', 'category_id');
    const created = await this.db.queryOne<CategoryRow>(
      `INSERT INTO category (category_id, parent_category_id, category_name)
       VALUES ($1, $2, $3)
       RETURNING category_id, parent_category_id, category_name`,
      [
        nextId,
        dto.parent_category_id ? String(dto.parent_category_id) : null,
        trimmed,
      ],
    );

    this.cache.invalidatePrefix('books:');
    return { category: created, created: true };
  }
}
