import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CartService } from './cart.service.js';
import { AddCartItemDto, UpdateCartItemDto } from './dto/cart.dto.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { Roles, RolesGuard } from '../common/guards/roles.guard.js';
import {
  CurrentUser,
  type AuthUserPayload,
} from '../common/decorators/current-user.decorator.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('member')
@Controller('cart')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  getCart(@CurrentUser() user: AuthUserPayload) {
    return this.cartService.getCart(user.sub);
  }

  @Post('items')
  addItem(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: AddCartItemDto,
  ) {
    return this.cartService.addItem(user.sub, dto.book_id, dto.quantity ?? 1);
  }

  @Patch('items/:bookId')
  updateItemQty(
    @CurrentUser() user: AuthUserPayload,
    @Param('bookId', ParseIntPipe) bookId: number,
    @Body() dto: UpdateCartItemDto,
  ) {
    return this.cartService.updateItemQty(user.sub, bookId, dto.quantity);
  }

  @Delete('items/:bookId')
  removeItem(
    @CurrentUser() user: AuthUserPayload,
    @Param('bookId', ParseIntPipe) bookId: number,
  ) {
    return this.cartService.removeItem(user.sub, bookId);
  }

  @Delete()
  clearCart(@CurrentUser() user: AuthUserPayload) {
    return this.cartService.clearCart(user.sub);
  }
}
