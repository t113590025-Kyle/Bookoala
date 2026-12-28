import {
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @IsEmail({}, { message: '請輸入有效的 Email 格式' })
  email: string;

  @IsString()
  @MinLength(6, { message: '密碼至少需 6 個字元' })
  @MaxLength(100)
  password: string;

  @IsString()
  @MinLength(1, { message: '請輸入姓名' })
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone_no?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string;
}

export class LoginDto {
  @IsEmail({}, { message: '請輸入有效的 Email 格式' })
  email: string;

  @IsString()
  @MinLength(1, { message: '請輸入密碼' })
  password: string;
}

export class UpdateProfileDto {
  @IsOptional()
  @IsEmail({}, { message: '請輸入有效的 Email 格式' })
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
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

export class ChangePasswordDto {
  @IsString()
  @MinLength(1, { message: '請輸入目前密碼' })
  current_password: string;

  @IsString()
  @MinLength(6, { message: '新密碼至少需 6 個字元' })
  @MaxLength(100)
  new_password: string;
}

export class ForgotPasswordDto {
  @IsEmail({}, { message: '請輸入有效的 Email 格式' })
  email: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone_no?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsString()
  @MinLength(6, { message: '新密碼至少需 6 個字元' })
  @MaxLength(100)
  new_password: string;
}

export class RefreshTokenDto {
  @IsString()
  @MinLength(1)
  refresh_token: string;
}
