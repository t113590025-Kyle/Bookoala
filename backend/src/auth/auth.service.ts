import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { StringValue } from 'ms';
import bcrypt from 'bcryptjs';
import { DatabaseService } from '../database/database.service.js';
import type { AuthUserPayload } from '../common/decorators/current-user.decorator.js';
import type {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  UpdateProfileDto,
} from './dto/auth.dto.js';

interface UserRow {
  user_id: number;
  email: string;
  name: string | null;
  password: string;
  address: string | null;
  phone_no: string | null;
  status: number;
  created_at: string;
  updated_at: string;
}

interface StaffRow {
  staff_id: number;
  name: string;
  email: string;
  password: string;
  phone_no: string | null;
  is_active: boolean;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  private async issueTokens(payload: AuthUserPayload) {
    const accessSecret =
      this.configService.get<string>('JWT_SECRET') ??
      'bookoala-dev-secret-change-me';
    const refreshSecret =
      this.configService.get<string>('JWT_REFRESH_SECRET') ??
      `${accessSecret}-refresh`;
    const accessExpiresIn = (this.configService.get<string>(
      'JWT_ACCESS_EXPIRES_IN',
    ) ?? '30m') as StringValue;
    const refreshExpiresIn = (this.configService.get<string>(
      'JWT_EXPIRES_IN',
    ) ?? '7d') as StringValue;

    const [access_token, refresh_token] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: accessSecret,
        expiresIn: accessExpiresIn,
      }),
      this.jwtService.signAsync(
        { ...payload, tokenType: 'refresh' },
        {
          secret: refreshSecret,
          expiresIn: refreshExpiresIn,
        },
      ),
    ]);

    return { access_token, refresh_token };
  }

  private async verifyPassword(
    plain: string,
    stored: string,
  ): Promise<boolean> {
    if (
      stored.startsWith('$2a$') ||
      stored.startsWith('$2b$') ||
      stored.startsWith('$2y$')
    ) {
      return bcrypt.compare(plain, stored);
    }
    return plain === stored;
  }

  private sanitizeUser(user: UserRow) {
    return {
      user_id: user.user_id,
      email: user.email,
      name: user.name,
      address: user.address,
      phone_no: user.phone_no,
      status: user.status,
      created_at: user.created_at,
    };
  }

  private sanitizeStaff(staff: StaffRow) {
    return {
      staff_id: staff.staff_id,
      name: staff.name,
      email: staff.email,
      phone_no: staff.phone_no,
      is_active: staff.is_active,
    };
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const phone = dto.phone_no?.trim() || null;

    const existingEmail = await this.db.queryOne<{ user_id: number }>(
      'SELECT user_id FROM users WHERE LOWER(email) = $1',
      [email],
    );
    if (existingEmail) {
      throw new ConflictException('此 Email 已被註冊 (BBS-B-801)');
    }

    if (phone) {
      const existingPhone = await this.db.queryOne<{ user_id: number }>(
        'SELECT user_id FROM users WHERE phone_no = $1',
        [phone],
      );
      if (existingPhone) {
        throw new ConflictException('此手機號碼已被註冊');
      }
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const createdUser = await this.db.transaction(async (client) => {
      const nextUserId = await this.db.getNextId('users', 'user_id', client);
      const userRes = await client.query<UserRow>(
        `INSERT INTO users (user_id, email, name, password, address, phone_no, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, 1, NOW(), NOW())
         RETURNING *`,
        [
          nextUserId,
          email,
          dto.name.trim(),
          hashedPassword,
          dto.address?.trim() || null,
          phone,
        ],
      );
      const user = userRes.rows[0];

      const nextCartId = await this.db.getNextId(
        'shopping_cart',
        'cart_id',
        client,
      );
      await client.query(
        'INSERT INTO shopping_cart (cart_id, user_id) VALUES ($1, $2)',
        [nextCartId, user.user_id],
      );

      return user;
    });

    const payload: AuthUserPayload = {
      sub: createdUser.user_id,
      role: 'member',
      email: createdUser.email,
      name: createdUser.name,
    };

    const tokens = await this.issueTokens(payload);
    return {
      ...tokens,
      user: this.sanitizeUser(createdUser),
    };
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.db.queryOne<UserRow>(
      'SELECT * FROM users WHERE LOWER(email) = $1',
      [email],
    );

    if (!user || !(await this.verifyPassword(dto.password, user.password))) {
      throw new UnauthorizedException('Email 或密碼錯誤');
    }

    if (user.status === 0) {
      throw new ForbiddenException('此帳號已被停用或列入黑名單');
    }
    if (user.status === 2) {
      throw new ForbiddenException('此帳號尚未完成驗證');
    }
    if (user.status === 3) {
      throw new ForbiddenException('此帳號已被刪除');
    }

    // 確保會員有購物車
    const cart = await this.db.queryOne<{ cart_id: number }>(
      'SELECT cart_id FROM shopping_cart WHERE user_id = $1',
      [user.user_id],
    );
    if (!cart) {
      const nextCartId = await this.db.getNextId('shopping_cart', 'cart_id');
      await this.db.query(
        'INSERT INTO shopping_cart (cart_id, user_id) VALUES ($1, $2)',
        [nextCartId, user.user_id],
      );
    }

    const payload: AuthUserPayload = {
      sub: user.user_id,
      role: 'member',
      email: user.email,
      name: user.name,
    };

    const tokens = await this.issueTokens(payload);
    return {
      ...tokens,
      user: this.sanitizeUser(user),
    };
  }

  async staffLogin(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const staff = await this.db.queryOne<StaffRow>(
      'SELECT * FROM staff WHERE LOWER(email) = $1',
      [email],
    );

    if (!staff || !(await this.verifyPassword(dto.password, staff.password))) {
      throw new UnauthorizedException('店員帳號或密碼錯誤');
    }

    if (!staff.is_active) {
      throw new ForbiddenException('此店員帳號非在職狀態，無法登入後台');
    }

    const payload: AuthUserPayload = {
      sub: staff.staff_id,
      role: 'staff',
      email: staff.email,
      name: staff.name,
    };

    const tokens = await this.issueTokens(payload);
    return {
      ...tokens,
      staff: this.sanitizeStaff(staff),
    };
  }

  async refreshTokens(refreshToken: string) {
    const accessSecret =
      this.configService.get<string>('JWT_SECRET') ??
      'bookoala-dev-secret-change-me';
    const refreshSecret =
      this.configService.get<string>('JWT_REFRESH_SECRET') ??
      `${accessSecret}-refresh`;

    let decoded: AuthUserPayload & { tokenType?: string };
    try {
      decoded = await this.jwtService.verifyAsync(refreshToken, {
        secret: refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Refresh Token 無效或已過期，請重新登入');
    }

    if (decoded.tokenType !== 'refresh') {
      throw new UnauthorizedException('無效的 Refresh Token 類型');
    }

    if (decoded.role === 'staff') {
      const staff = await this.db.queryOne<StaffRow>(
        'SELECT * FROM staff WHERE staff_id = $1',
        [String(decoded.sub)],
      );
      if (!staff || !staff.is_active) {
        throw new UnauthorizedException('店員帳號無效或已停職');
      }
      const tokens = await this.issueTokens({
        sub: staff.staff_id,
        role: 'staff',
        email: staff.email,
        name: staff.name,
      });
      return { ...tokens, role: 'staff', staff: this.sanitizeStaff(staff) };
    }

    const user = await this.db.queryOne<UserRow>(
      'SELECT * FROM users WHERE user_id = $1',
      [String(decoded.sub)],
    );
    if (!user || user.status !== 1) {
      throw new UnauthorizedException('會員帳號無效或已停用');
    }
    const tokens = await this.issueTokens({
      sub: user.user_id,
      role: 'member',
      email: user.email,
      name: user.name,
    });
    return { ...tokens, role: 'member', user: this.sanitizeUser(user) };
  }

  async getMe(authUser: AuthUserPayload) {
    if (authUser.role === 'staff') {
      const staff = await this.db.queryOne<StaffRow>(
        'SELECT * FROM staff WHERE staff_id = $1',
        [authUser.sub],
      );
      if (!staff || !staff.is_active) {
        throw new UnauthorizedException('店員帳號無效或已停職');
      }
      return { role: 'staff', staff: this.sanitizeStaff(staff) };
    }

    const user = await this.db.queryOne<UserRow>(
      'SELECT * FROM users WHERE user_id = $1',
      [authUser.sub],
    );
    if (!user || user.status !== 1) {
      throw new UnauthorizedException('會員帳號無效或已停用');
    }
    return { role: 'member', user: this.sanitizeUser(user) };
  }

  async updateProfile(userId: number | string, dto: UpdateProfileDto) {
    const email = dto.email?.trim().toLowerCase();
    if (email) {
      const emailConflict = await this.db.queryOne<{ user_id: string }>(
        'SELECT user_id FROM users WHERE LOWER(email) = $1 AND user_id != $2',
        [email, String(userId)],
      );
      if (emailConflict) {
        throw new ConflictException('此 Email 已被其他會員使用 (BBS-B-801)');
      }
    }

    const phone = dto.phone_no?.trim();
    if (phone) {
      const conflict = await this.db.queryOne<{ user_id: string }>(
        'SELECT user_id FROM users WHERE phone_no = $1 AND user_id != $2',
        [phone, String(userId)],
      );
      if (conflict) {
        throw new ConflictException('此手機號碼已被其他會員使用');
      }
    }

    const updated = await this.db.queryOne<UserRow>(
      `UPDATE users
       SET email = COALESCE($1, email),
           name = COALESCE($2, name),
           phone_no = COALESCE($3, phone_no),
           address = COALESCE($4, address),
           updated_at = NOW()
       WHERE user_id = $5
       RETURNING *`,
      [
        email ?? null,
        dto.name?.trim() ?? null,
        phone ?? null,
        dto.address?.trim() ?? null,
        String(userId),
      ],
    );

    if (!updated) {
      throw new BadRequestException('找不到會員資料');
    }

    return { user: this.sanitizeUser(updated) };
  }

  async changePassword(userId: number | string, dto: ChangePasswordDto) {
    const user = await this.db.queryOne<UserRow>(
      'SELECT * FROM users WHERE user_id = $1',
      [String(userId)],
    );
    if (!user) {
      throw new BadRequestException('找不到會員資料');
    }
    const ok = await this.verifyPassword(dto.current_password, user.password);
    if (!ok) {
      throw new UnauthorizedException('目前密碼輸入錯誤');
    }
    const hashed = await bcrypt.hash(dto.new_password, 10);
    await this.db.query(
      'UPDATE users SET password = $1, updated_at = NOW() WHERE user_id = $2',
      [hashed, String(userId)],
    );
    return { updated: true };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.db.queryOne<UserRow>(
      'SELECT * FROM users WHERE LOWER(email) = $1',
      [email],
    );
    if (!user) {
      throw new BadRequestException('找不到此 Email 對應的會員帳號');
    }
    if (user.status !== 1) {
      throw new ForbiddenException('此帳號目前狀態無法重設密碼');
    }

    // 依資料庫現有資料進行身分驗證：優先比對手機號碼，若未設定手機則比對姓名
    if (user.phone_no) {
      if (!dto.phone_no || dto.phone_no.trim() !== user.phone_no.trim()) {
        throw new UnauthorizedException('聯絡手機驗證不符，無法重設密碼');
      }
    } else if (user.name) {
      if (!dto.name || dto.name.trim() !== user.name.trim()) {
        throw new UnauthorizedException('會員姓名驗證不符，無法重設密碼');
      }
    }

    const hashed = await bcrypt.hash(dto.new_password, 10);
    await this.db.query(
      'UPDATE users SET password = $1, updated_at = NOW() WHERE user_id = $2',
      [hashed, user.user_id],
    );
    return { reset: true };
  }
}
