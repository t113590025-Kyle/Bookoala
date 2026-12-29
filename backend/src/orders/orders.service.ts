import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { CacheService } from '../cache/cache.module.js';
import type { CheckoutDto, UpdateOrderStatusDto } from './dto/orders.dto.js';

interface CartItemTxRow {
  cart_item_id: number;
  book_id: number;
  quantity: number;
}

interface BookLockRow {
  book_id: number;
  title: string;
  price: number;
  quantity: number;
  status: number;
  is_deleted: boolean;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly db: DatabaseService,
    private readonly cache: CacheService,
  ) {}

  async checkout(userId: number | string, dto: CheckoutDto) {
    const result = await this.db.transaction(async (client) => {
      if (dto.name || dto.phone_no || dto.address) {
        await client.query(
          `UPDATE users
           SET name = COALESCE($1, name),
               phone_no = COALESCE($2, phone_no),
               address = COALESCE($3, address),
               updated_at = NOW()
           WHERE user_id = $4`,
          [
            dto.name?.trim() ?? null,
            dto.phone_no?.trim() ?? null,
            dto.address?.trim() ?? null,
            userId,
          ],
        );
      }

      const cartRes = await client.query<{ cart_id: number }>(
        'SELECT cart_id FROM shopping_cart WHERE user_id = $1',
        [userId],
      );
      const cart = cartRes.rows[0];
      if (!cart) {
        throw new BadRequestException('購物車內沒有任何商品 (BBS-B-804)');
      }

      const cartItemsRes = await client.query<CartItemTxRow>(
        `SELECT cart_item_id, book_id, quantity
         FROM cart_item
         WHERE cart_id = $1 AND quantity > 0
         ORDER BY book_id ASC`,
        [cart.cart_id],
      );
      const cartItems = cartItemsRes.rows;
      if (cartItems.length === 0) {
        throw new BadRequestException('購物車內沒有任何商品 (BBS-B-804)');
      }

      let totalPrice = 0;
      const verifiedItems: Array<{
        book_id: number;
        buy_qty: number;
        unit_price: number;
        new_stock: number;
      }> = [];

      // 依 book_id 順序鎖定列以避免死鎖，並驗證庫存 (BBS-B-803)
      for (const item of cartItems) {
        const bookRes = await client.query<BookLockRow>(
          `SELECT book_id, title, price, quantity, status, is_deleted
           FROM book
           WHERE book_id = $1
           FOR UPDATE`,
          [item.book_id],
        );
        const book = bookRes.rows[0];

        if (!book || book.is_deleted) {
          throw new BadRequestException(`書籍 #${item.book_id} 已下架或不存在`);
        }
        if (book.status === 1 || book.status === 3) {
          throw new BadRequestException(`《${book.title}》目前無法購買`);
        }
        if (book.quantity < item.quantity) {
          throw new BadRequestException(
            `《${book.title}》庫存不足（現有 ${book.quantity} 本，欲購買 ${item.quantity} 本）`,
          );
        }

        totalPrice += book.price * item.quantity;
        verifiedItems.push({
          book_id: book.book_id,
          buy_qty: item.quantity,
          unit_price: book.price,
          new_stock: book.quantity - item.quantity,
        });
      }

      // 線上支付初始為 0(未付款)，待模擬金流頁面完成付款後更新為 1(已付款)或 2(付款失敗)
      const paymentStatus = 0;

      const nextOrderId = await this.db.getNextId('orders', 'order_id', client);
      const orderRes = await client.query<{
        order_id: string;
        user_id: string;
        total_price: number;
        status: number;
        payment_method: number;
        payment_status: number;
        created_at: string;
      }>(
        `INSERT INTO orders (
           order_id, user_id, total_price, status, created_at, updated_at, payment_method, payment_status
         )
         VALUES ($1, $2, $3, 0, NOW(), NOW(), $4, $5)
         RETURNING *`,
        [nextOrderId, String(userId), totalPrice, dto.payment_method, paymentStatus],
      );
      const order = orderRes.rows[0];

      for (const item of verifiedItems) {
        const nextOrderItemId = await this.db.getNextId(
          'order_item',
          'order_item_id',
          client,
        );
        await client.query(
          `INSERT INTO order_item (order_item_id, order_id, book_id, quantity, unit_price)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            nextOrderItemId,
            order.order_id,
            String(item.book_id),
            item.buy_qty,
            item.unit_price,
          ],
        );

        await client.query(
          `UPDATE book
           SET quantity = $1,
               status = CASE WHEN $1 = 0 THEN 1 ELSE status END,
               updated_at = NOW()
           WHERE book_id = $2`,
          [item.new_stock, item.book_id],
        );
      }

      await client.query('DELETE FROM cart_item WHERE cart_id = $1', [
        cart.cart_id,
      ]);

      return {
        order,
        items: verifiedItems,
      };
    });
    this.cache.invalidatePrefix('books:');
    return result;
  }

  async simulatePayment(
    userId: number | string,
    orderId: number,
    success: boolean,
  ) {
    const order = await this.db.queryOne<{
      order_id: string;
      user_id: string;
      status: number;
      payment_method: number;
      payment_status: number;
    }>('SELECT * FROM orders WHERE order_id = $1', [String(orderId)]);

    if (!order) {
      throw new NotFoundException(`找不到訂單 #${orderId}`);
    }
    if (String(order.user_id) !== String(userId)) {
      throw new ForbiddenException('您無權操作此訂單付款');
    }
    if (order.status === 3) {
      throw new BadRequestException('已取消的訂單無法進行付款');
    }
    if (order.payment_method !== 0) {
      throw new BadRequestException('此訂單為貨到付款，無需線上支付');
    }
    if (order.payment_status === 1) {
      throw new BadRequestException('此訂單已完成付款');
    }

    const nextPaymentStatus = success ? 1 : 2;
    const updated = await this.db.queryOne(
      `UPDATE orders
       SET payment_status = $1, updated_at = NOW()
       WHERE order_id = $2
       RETURNING *`,
      [nextPaymentStatus, String(orderId)],
    );
    return { order: updated };
  }

  async findMyOrders(userId: number | string) {
    const orders = await this.db.query(
      `
      SELECT
        o.*,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'order_item_id', oi.order_item_id,
                'book_id', oi.book_id,
                'quantity', oi.quantity,
                'unit_price', oi.unit_price,
                'title', b.title,
                'isbn', b.isbn,
                'cover_image', b.cover_image,
                'has_review', EXISTS(
                  SELECT 1 FROM review r WHERE r.order_item_id = oi.order_item_id
                )
              ) ORDER BY oi.order_item_id ASC
            )
            FROM order_item oi
            JOIN book b ON b.book_id = oi.book_id
            WHERE oi.order_id = o.order_id
          ),
          '[]'::json
        ) AS items
      FROM orders o
      WHERE o.user_id = $1
      ORDER BY o.created_at DESC, o.order_id DESC
      `,
      [userId],
    );
    return { items: orders };
  }

  async cancelMyOrder(userId: number | string, orderId: number) {
    const result = await this.db.transaction(async (client) => {
      const orderRes = await client.query<{
        order_id: number;
        user_id: number;
        status: number;
        payment_status: number;
      }>('SELECT * FROM orders WHERE order_id = $1 FOR UPDATE', [orderId]);
      const order = orderRes.rows[0];

      if (!order) {
        throw new NotFoundException(`找不到訂單 #${orderId}`);
      }
      if (String(order.user_id) !== String(userId)) {
        throw new ForbiddenException('您無權取消此訂單');
      }
      if (order.status !== 0) {
        throw new BadRequestException('僅「待出貨」狀態的訂單可由會員自行取消');
      }

      const itemsRes = await client.query<{ book_id: number; quantity: number }>(
        'SELECT book_id, quantity FROM order_item WHERE order_id = $1',
        [orderId],
      );
      for (const item of itemsRes.rows) {
        await client.query(
          `UPDATE book
           SET quantity = quantity + $1,
               status = CASE WHEN status = 1 AND quantity + $1 > 0 THEN 0 ELSE status END,
               updated_at = NOW()
           WHERE book_id = $2`,
          [item.quantity, item.book_id],
        );
      }

      const nextPaymentStatus = order.payment_status === 1 ? 3 : order.payment_status;
      const updated = await client.query(
        `UPDATE orders
         SET status = 3, payment_status = $1, updated_at = NOW()
         WHERE order_id = $2
         RETURNING *`,
        [nextPaymentStatus, orderId],
      );

      return { order: updated.rows[0] };
    });
    this.cache.invalidatePrefix('books:');
    return result;
  }

  async findAllForStaff() {
    const orders = await this.db.query(
      `
      SELECT
        o.*,
        u.name AS member_name,
        u.email AS member_email,
        u.phone_no AS member_phone,
        u.address AS member_address,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'order_item_id', oi.order_item_id,
                'book_id', oi.book_id,
                'quantity', oi.quantity,
                'unit_price', oi.unit_price,
                'title', b.title,
                'isbn', b.isbn
              ) ORDER BY oi.order_item_id ASC
            )
            FROM order_item oi
            JOIN book b ON b.book_id = oi.book_id
            WHERE oi.order_id = o.order_id
          ),
          '[]'::json
        ) AS items,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'staff_id', so.staff_id,
                'staff_name', s.name,
                'action_time', so.action_time,
                'action_type', so.action_type,
                'note', so.note
              ) ORDER BY so.action_time DESC
            )
            FROM staff_order so
            JOIN staff s ON s.staff_id = so.staff_id
            WHERE so.order_id = o.order_id
          ),
          '[]'::json
        ) AS staff_logs
      FROM orders o
      JOIN users u ON u.user_id = o.user_id
      ORDER BY o.created_at DESC, o.order_id DESC
      `,
    );
    return { items: orders };
  }

  async updateStatusByStaff(
    staffId: number | string,
    orderId: number,
    dto: UpdateOrderStatusDto,
  ) {
    const result = await this.db.transaction(async (client) => {
      const orderRes = await client.query<{
        order_id: number;
        status: number;
        payment_status: number;
      }>('SELECT * FROM orders WHERE order_id = $1 FOR UPDATE', [orderId]);
      const order = orderRes.rows[0];

      if (!order) {
        throw new NotFoundException(`找不到訂單 #${orderId}`);
      }

      // 若從非取消狀態轉為取消 (3)，回補庫存
      if (order.status !== 3 && dto.status === 3) {
        const itemsRes = await client.query<{
          book_id: number;
          quantity: number;
        }>('SELECT book_id, quantity FROM order_item WHERE order_id = $1', [
          orderId,
        ]);
        for (const item of itemsRes.rows) {
          await client.query(
            `UPDATE book
             SET quantity = quantity + $1,
                 status = CASE WHEN status = 1 AND quantity + $1 > 0 THEN 0 ELSE status END,
                 updated_at = NOW()
             WHERE book_id = $2`,
            [item.quantity, item.book_id],
          );
        }
      }

      let nextPaymentStatus = dto.payment_status ?? order.payment_status;
      if (dto.action_type === 3) {
        nextPaymentStatus = 3; // 處理退款 -> 已退款
      }

      const updatedOrderRes = await client.query(
        `UPDATE orders
         SET status = $1,
             payment_status = $2,
             updated_at = NOW()
         WHERE order_id = $3
         RETURNING *`,
        [dto.status, nextPaymentStatus, orderId],
      );

      // 先查詢該店員對此訂單是否已有紀錄，有則更新覆蓋、無則新增（不依賴 ON CONFLICT 約束）
      const defaultActionType =
        dto.action_type ?? (dto.status === 3 ? 4 : dto.status);
      const existingStaffOrder = await client.query(
        'SELECT 1 FROM staff_order WHERE staff_id = $1 AND order_id = $2 LIMIT 1',
        [String(staffId), String(orderId)],
      );
      if (existingStaffOrder.rows.length > 0) {
        await client.query(
          `UPDATE staff_order
           SET action_time = NOW(),
               action_type = $1,
               note = $2
           WHERE staff_id = $3 AND order_id = $4`,
          [defaultActionType, dto.note ?? null, String(staffId), String(orderId)],
        );
      } else {
        await client.query(
          `INSERT INTO staff_order (staff_id, order_id, action_time, action_type, note)
           VALUES ($1, $2, NOW(), $3, $4)`,
          [String(staffId), String(orderId), defaultActionType, dto.note ?? null],
        );
      }

      return { order: updatedOrderRes.rows[0] };
    });
    this.cache.invalidatePrefix('books:');
    return result;
  }
}
