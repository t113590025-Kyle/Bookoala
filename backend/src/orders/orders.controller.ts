import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { OrdersService } from './orders.service.js';
import { CheckoutDto, SimulatePaymentDto, UpdateOrderStatusDto } from './dto/orders.dto.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { Roles, RolesGuard } from '../common/guards/roles.guard.js';
import {
  CurrentUser,
  type AuthUserPayload,
} from '../common/decorators/current-user.decorator.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Roles('member')
  @Post('checkout')
  checkout(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: CheckoutDto,
  ) {
    return this.ordersService.checkout(user.sub, dto);
  }

  @Roles('member')
  @Post(':id/pay')
  simulatePayment(
    @CurrentUser() user: AuthUserPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SimulatePaymentDto,
  ) {
    return this.ordersService.simulatePayment(user.sub, id, dto.success);
  }

  @Roles('member')
  @Get('my')
  findMyOrders(@CurrentUser() user: AuthUserPayload) {
    return this.ordersService.findMyOrders(user.sub);
  }

  @Roles('member')
  @Patch(':id/cancel')
  cancelMyOrder(
    @CurrentUser() user: AuthUserPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ordersService.cancelMyOrder(user.sub, id);
  }

  @Roles('staff')
  @Get()
  findAllForStaff() {
    return this.ordersService.findAllForStaff();
  }

  @Roles('staff')
  @Patch(':id/status')
  updateStatusByStaff(
    @CurrentUser() user: AuthUserPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateStatusByStaff(user.sub, id, dto);
  }
}
