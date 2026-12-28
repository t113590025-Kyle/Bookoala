import { Controller, Get, Injectable, Module, UseGuards } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { Roles, RolesGuard } from '../common/guards/roles.guard.js';

@Injectable()
export class FinanceService {
  constructor(private readonly db: DatabaseService) {}

  async getSummary() {
    // BBS-B-805: 全站營業額統計僅計入「已完成付款」(payment_status = 1) 且未取消/退款 (status != 3) 之訂單
    const summary = await this.db.queryOne<{
      total_revenue: string;
      paid_order_count: string;
    }>(
      `SELECT
         COALESCE(SUM(total_price), 0) AS total_revenue,
         COUNT(*) AS paid_order_count
       FROM orders
       WHERE payment_status = 1 AND status != 3`,
    );

    const topBooks = await this.db.query(
      `SELECT
         b.book_id,
         b.title,
         b.isbn,
         SUM(oi.quantity) AS sold_quantity,
         SUM(oi.quantity * oi.unit_price) AS revenue
       FROM order_item oi
       JOIN orders o ON o.order_id = oi.order_id
       JOIN book b ON b.book_id = oi.book_id
       WHERE o.payment_status = 1 AND o.status != 3
       GROUP BY b.book_id, b.title, b.isbn
       ORDER BY sold_quantity DESC, revenue DESC
       LIMIT 10`,
    );

    return {
      total_revenue: Number(summary?.total_revenue ?? 0),
      paid_order_count: Number(summary?.paid_order_count ?? 0),
      top_books: topBooks.map((r) => ({
        ...r,
        sold_quantity: Number(r.sold_quantity),
        revenue: Number(r.revenue),
      })),
    };
  }
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('staff')
@Controller('finance')
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  @Get('summary')
  getSummary() {
    return this.financeService.getSummary();
  }
}

@Module({
  controllers: [FinanceController],
  providers: [FinanceService],
})
export class FinanceModule {}
