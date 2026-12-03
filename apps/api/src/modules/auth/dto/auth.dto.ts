import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Matches, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'superadmin@stockpilot.demo' })
  @IsEmail({}, { message: 'Format email tidak valid' })
  email: string;

  @ApiProperty({ example: 'Password123!' })
  @IsString()
  @MinLength(6, { message: 'Kata sandi minimal 6 karakter' })
  password: string;
}

export class RefreshDto {
  @ApiPropertyOptional({ description: 'Opsional. Cookie sp_refresh digunakan jika tidak diberikan.' })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  currentPassword: string;

  @ApiProperty({ example: 'PasswordBaru123!' })
  @IsString()
  @MinLength(8, { message: 'Kata sandi baru minimal 8 karakter' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
    message: 'Kata sandi harus memuat huruf besar, huruf kecil, dan angka',
  })
  newPassword: string;
}
