import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, MaxLength } from 'class-validator';

export class CheckoutDto {
  @Type(() => Number)
  @IsIn([0, 1], { message: 'payment_method 必須為 0 (線上支付) 或 1 (貨到付款)' })
  payment_method: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone_no?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string;
}

export class SimulatePaymentDto {
  @IsBoolean()
  success: boolean;
}

export class UpdateOrderStatusDto {
  @Type(() => Number)
  @IsIn([0, 1, 2, 3], {
    message: 'status 必須為 0(待出貨), 1(待取貨), 2(已取貨), 3(已取消)',
  })
  status: number;

  @IsOptional()
  @Type(() => Number)
  @IsIn([0, 1, 2, 3])
  payment_status?: number;

  @IsOptional()
  @Type(() => Number)
  @IsIn([0, 1, 2, 3, 4], {
    message:
      'action_type 必須為 0(確認訂單), 1(包裝中), 2(已出貨), 3(處理退款), 4(取消訂單)',
  })
  action_type?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
