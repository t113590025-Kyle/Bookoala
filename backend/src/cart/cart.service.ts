import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

export interface CartItemRow {
  cart_item_id: number;
  cart_id: number;
  book_id: number;
  buy_qty: number;
  isbn: string;
  title: string;
  price: number;
  status: number;
  stock_qty: number;
  cover_image: string | null;
  publisher_name: string | null;
  authors: Array<{ author_id: number; name: string }>;
}

@Injectable()
export class CartService {
  constructor(private readonly db: DatabaseService) {}

  private async ensureCartId(userId: number | string): Promise<string> {
    const existing = await this.db.queryOne<{ cart_id: string }>(
      'SELECT cart_id FROM shopping_cart WHERE user_id = $1',
      [String(userId)],
    );
    if (existing) {
      return existing.cart_id;
    }
    const nextCartId = await this.db.getNextId('shopping_cart', 'cart_id');
    const created = await this.db.queryOne<{ cart_id: string }>(
      'INSERT INTO shopping_cart (cart_id, user_id) VALUES ($1, $2) RETURNING cart_id',
      [nextCartId, String(userId)],
    );
    return created!.cart_id;
  }

  async getCart(userId: number | string) {
    const cartId = await this.ensureCartId(userId);
    const items = await this.db.query<CartItemRow>(
      `
      SELECT
        ci.cart_item_id,
        ci.cart_id,
        ci.book_id,
        ci.quantity AS buy_qty,
        b.isbn,
        b.title,
        b.price,
        b.status,
        b.quantity AS stock_qty,
        b.cover_image,
        p.publisher_name,
        COALESCE(
          (
            SELECT json_agg(json_build_object('author_id', a.author_id, 'name', a.name))
            FROM author_book ab
            JOIN author a ON a.author_id = ab.author_id
            WHERE ab.book_id = b.book_id
          ),
          '[]'::json
        ) AS authors
      FROM cart_item ci
      JOIN book b ON b.book_id = ci.book_id
      LEFT JOIN publisher p ON p.publisher_id = b.publisher_id
      WHERE ci.cart_id = $1 AND b.is_deleted = FALSE
      ORDER BY ci.cart_item_id ASC
      `,
      [cartId],
    );

    const total_count = items.reduce((sum, i) => sum + i.buy_qty, 0);
    const total_price = items.reduce((sum, i) => sum + i.price * i.buy_qty, 0);

    return {
      cart_id: cartId,
      items,
      total_count,
      total_price,
    };
  }

  async addItem(
    userId: number | string,
    bookId: number,
    quantity = 1,
  ) {
    const cartId = await this.ensureCartId(userId);
    const book = await this.db.queryOne<{
      book_id: number;
      title: string;
      status: number;
      quantity: number;
      is_deleted: boolean;
    }>('SELECT book_id, title, status, quantity, is_deleted FROM book WHERE book_id = $1', [
      bookId,
    ]);

    if (!book || book.is_deleted) {
      throw new NotFoundException('找不到該書籍');
    }
    if (book.status === 1 || book.status === 3 || book.quantity <= 0) {
      throw new BadRequestException('該書籍目前無法購買（缺貨中或已絕版）');
    }

    const existing = await this.db.queryOne<{
      cart_item_id: number;
      quantity: number;
    }>(
      'SELECT cart_item_id, quantity FROM cart_item WHERE cart_id = $1 AND book_id = $2',
      [cartId, bookId],
    );

    const nextQty = (existing?.quantity ?? 0) + quantity;
    if (nextQty > book.quantity) {
      throw new BadRequestException(
        `《${book.title}》已達現有庫存上限 (${book.quantity} 本)`,
      );
    }

    if (existing) {
      await this.db.query(
        'UPDATE cart_item SET quantity = $1 WHERE cart_item_id = $2',
        [nextQty, existing.cart_item_id],
      );
    } else {
      const nextCartItemId = await this.db.getNextId(
        'cart_item',
        'cart_item_id',
      );
      await this.db.query(
        'INSERT INTO cart_item (cart_item_id, book_id, cart_id, quantity) VALUES ($1, $2, $3, $4)',
        [nextCartItemId, String(bookId), cartId, nextQty],
      );
    }

    return this.getCart(userId);
  }

  async updateItemQty(
    userId: number | string,
    bookId: number,
    quantity: number,
  ) {
    const cartId = await this.ensureCartId(userId);

    if (quantity <= 0) {
      await this.db.query(
        'DELETE FROM cart_item WHERE cart_id = $1 AND book_id = $2',
        [cartId, bookId],
      );
      return this.getCart(userId);
    }

    const book = await this.db.queryOne<{
      book_id: number;
      title: string;
      quantity: number;
      is_deleted: boolean;
    }>('SELECT book_id, title, quantity, is_deleted FROM book WHERE book_id = $1', [
      bookId,
    ]);

    if (!book || book.is_deleted) {
      throw new NotFoundException('找不到該書籍');
    }
    if (quantity > book.quantity) {
      throw new BadRequestException(
        `《${book.title}》現有庫存僅剩 ${book.quantity} 本`,
      );
    }

    const updated = await this.db.queryOne<{ cart_item_id: number }>(
      'UPDATE cart_item SET quantity = $1 WHERE cart_id = $2 AND book_id = $3 RETURNING cart_item_id',
      [quantity, cartId, bookId],
    );
    if (!updated) {
      throw new NotFoundException('購物車內找不到此書籍');
    }

    return this.getCart(userId);
  }

  async removeItem(userId: number | string, bookId: number) {
    const cartId = await this.ensureCartId(userId);
    await this.db.query(
      'DELETE FROM cart_item WHERE cart_id = $1 AND book_id = $2',
      [cartId, bookId],
    );
    return this.getCart(userId);
  }

  async clearCart(userId: number | string) {
    const cartId = await this.ensureCartId(userId);
    await this.db.query('DELETE FROM cart_item WHERE cart_id = $1', [cartId]);
    return this.getCart(userId);
  }
}
