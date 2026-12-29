import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { CreateReviewDto } from './dto/reviews.dto.js';

@Injectable()
export class ReviewsService {
  constructor(private readonly db: DatabaseService) {}

  async findByBook(bookId: number) {
    const items = await this.db.query(
      `
      SELECT
        r.review_id,
        r.order_item_id,
        r.rating,
        r.comment,
        r.created_at,
        COALESCE(u.name, '匿名會員') AS reviewer_name
      FROM review r
      JOIN order_item oi ON oi.order_item_id = r.order_item_id
      JOIN orders o ON o.order_id = oi.order_id
      JOIN users u ON u.user_id = o.user_id
      WHERE oi.book_id = $1
      ORDER BY r.created_at DESC
      `,
      [String(bookId)],
    );
    const avg =
      items.length > 0
        ? Number(
            (
              items.reduce((s, r) => s + Number(r.rating), 0) / items.length
            ).toFixed(1),
          )
        : null;
    return { items, average_rating: avg, total_count: items.length };
  }

  async create(userId: number | string, dto: CreateReviewDto) {
    const orderItem = await this.db.queryOne<{
      order_item_id: number;
      user_id: number;
      order_status: number;
    }>(
      `
      SELECT oi.order_item_id, o.user_id, o.status AS order_status
      FROM order_item oi
      JOIN orders o ON o.order_id = oi.order_id
      WHERE oi.order_item_id = $1
      `,
      [dto.order_item_id],
    );

    if (!orderItem) {
      throw new NotFoundException('找不到對應的訂單商品項目');
    }
    if (String(orderItem.user_id) !== String(userId)) {
      throw new ForbiddenException('僅能針對自己購買的商品發表書評');
    }
    if (orderItem.order_status !== 2) {
      throw new BadRequestException(
        '僅訂單狀態為「已取貨」的商品可進行評分與評論 (BBS-B-806)',
      );
    }

    const existing = await this.db.queryOne<{ review_id: number }>(
      'SELECT review_id FROM review WHERE order_item_id = $1',
      [String(dto.order_item_id)],
    );
    if (existing) {
      throw new ConflictException('此筆購買項目已發表過書評');
    }

    const nextReviewId = await this.db.getNextId('review', 'review_id');
    let created;
    try {
      created = await this.db.queryOne(
        `INSERT INTO review (review_id, order_item_id, user_id, rating, comment, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
         RETURNING *`,
        [
          nextReviewId,
          String(dto.order_item_id),
          String(userId),
          dto.rating,
          dto.comment?.trim() ?? null,
        ],
      );
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === '42703') {
        created = await this.db.queryOne(
          `INSERT INTO review (review_id, order_item_id, rating, comment, created_at, updated_at)
           VALUES ($1, $2, $3, $4, NOW(), NOW())
           RETURNING *`,
          [
            nextReviewId,
            String(dto.order_item_id),
            dto.rating,
            dto.comment?.trim() ?? null,
          ],
        );
      } else {
        throw err;
      }
    }
    return { review: created };
  }
}
