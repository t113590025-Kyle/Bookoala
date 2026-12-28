import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn } from 'class-validator';
import { DatabaseService } from '../database/database.service.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { Roles, RolesGuard } from '../common/guards/roles.guard.js';

export class UpdateMemberStatusDto {
  @Type(() => Number)
  @IsIn([0, 1, 2, 3], {
    message: 'status 必須為 0(停用), 1(正常), 2(未驗證), 3(已刪除)',
  })
  status: number;
}

@Injectable()
export class MembersService {
  constructor(private readonly db: DatabaseService) {}

  async findAll() {
    const items = await this.db.query(
      `SELECT user_id, email, name, phone_no, address, status, created_at, updated_at
       FROM users
       ORDER BY user_id ASC`,
    );
    return { items };
  }

  async updateStatus(userId: number, status: number) {
    const updated = await this.db.queryOne(
      `UPDATE users
       SET status = $1, updated_at = NOW()
       WHERE user_id = $2
       RETURNING user_id, email, name, phone_no, address, status, updated_at`,
      [status, userId],
    );
    if (!updated) {
      throw new NotFoundException(`找不到會員 #${userId}`);
    }
    return { member: updated };
  }
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('staff')
@Controller('members')
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  @Get()
  findAll() {
    return this.membersService.findAll();
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateMemberStatusDto,
  ) {
    return this.membersService.updateStatus(id, dto.status);
  }
}

@Module({
  controllers: [MembersController],
  providers: [MembersService],
})
export class MembersModule {}
