import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import { Algorithm, hash as argonHash, verify as argonVerify } from '@node-rs/argon2';
import type { RoleName } from '@prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit-logs/audit.service';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import type { ChangePasswordDto, LoginDto, RefreshDto } from './dto/auth.dto';
import type { JwtPayload } from './strategies/jwt.strategy';

interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface SafeUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: RoleName;
  branchIds: string[];
  branches: Array<{ id: string; code: string; name: string; isPrimary: boolean }>;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async login(dto: LoginDto, req: Request): Promise<{ user: SafeUser; tokens: TokenPair }> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
      include: { role: true, branches: { include: { branch: true } } },
    });
    if (!user || !user.isActive) throw new UnauthorizedException('Email atau kata sandi salah');
    const valid = await argonVerify(user.passwordHash, dto.password);
    if (!valid) {
      this.audit.logAsync({
        action: 'LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        description: 'Upaya login dengan kata sandi salah',
        ipAddress: this.ipOf(req),
      });
      throw new UnauthorizedException('Email atau kata sandi salah');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.issueTokens(user.id, user.email, user.role.name, user.branches.map((b) => b.branchId), req);
    this.audit.logAsync({
      action: 'LOGIN',
      entityType: 'User',
      entityId: user.id,
      description: 'Login berhasil',
      userId: user.id,
      ipAddress: this.ipOf(req),
    });
    return { user: this.toSafeUser(user), tokens };
  }

  async refresh(dto: RefreshDto, req: Request): Promise<{ tokens: TokenPair }> {
    const token = dto.refreshToken ?? this.cookieOf(req, 'sp_refresh');
    if (!token) throw new UnauthorizedException('Token penyegar tidak ditemukan');
    const hashed = this.hashToken(token);
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashed } });
    if (!stored || stored.revokedAt || stored.expiresAt <= new Date()) {
      throw new UnauthorizedException('Token penyegar tidak valid atau kedaluarsa');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: stored.userId },
      include: { role: true, branches: { include: { branch: true } } },
    });
    if (!user || !user.isActive) throw new UnauthorizedException('Akun tidak aktif');

    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });
    const tokens = await this.issueTokens(
      user.id,
      user.email,
      user.role.name,
      user.branches.map((b) => b.branchId),
      req,
    );
    return { tokens };
  }

  async logout(req: Request): Promise<void> {
    const token = this.cookieOf(req, 'sp_refresh');
    if (token) {
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash: this.hashToken(token), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }

  async me(user: AuthenticatedUser): Promise<SafeUser> {
    const found = await this.prisma.user.findUnique({
      where: { id: user.id },
      include: { role: true, branches: { include: { branch: true }, orderBy: { isPrimary: 'desc' } } },
    });
    if (!found) throw new UnauthorizedException('Akun tidak ditemukan');
    return this.toSafeUser(found);
  }

  async changePassword(user: AuthenticatedUser, dto: ChangePasswordDto): Promise<void> {
    const account = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!account) throw new UnauthorizedException('Akun tidak ditemukan');
    const valid = await argonVerify(account.passwordHash, dto.currentPassword);
    if (!valid) throw new UnauthorizedException('Kata sandi saat ini tidak benar');

    const passwordHash = await argonHash(dto.newPassword, {
      algorithm: Algorithm.Argon2id,
      memoryCost: 19_456,
      timeCost: 3,
      parallelism: 1,
    });
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, passwordChangedAt: new Date() },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    this.audit.logAsync({
      action: 'PASSWORD_CHANGE',
      entityType: 'User',
      entityId: user.id,
      userId: user.id,
      description: 'Kata sandi diubah',
    });
  }

  setCookies(res: Response, tokens: TokenPair): void {
    const secure = this.config.get<boolean>('COOKIE_SECURE') ?? this.config.get<string>('NODE_ENV') === 'production';
    const sameSite = this.config.get<'lax' | 'strict' | 'none'>('COOKIE_SAMESITE') ?? (secure ? 'none' : 'lax');
    const domain = this.config.get<string>('COOKIE_DOMAIN');
    const base = { httpOnly: true, secure, sameSite, path: '/', ...(domain ? { domain } : {}) };
    res.cookie('sp_access', tokens.accessToken, {
      ...base,
      maxAge: tokens.expiresIn * 1000,
    });
    res.cookie('sp_refresh', tokens.refreshToken, {
      ...base,
      maxAge: this.config.get<number>('JWT_REFRESH_TTL')! * 1000,
    });
  }

  clearCookies(res: Response): void {
    const secure = this.config.get<boolean>('COOKIE_SECURE') ?? this.config.get<string>('NODE_ENV') === 'production';
    const sameSite = this.config.get<'lax' | 'strict' | 'none'>('COOKIE_SAMESITE') ?? (secure ? 'none' : 'lax');
    const base = { httpOnly: true, secure, sameSite, path: '/', ...(this.config.get<string>('COOKIE_DOMAIN') ? { domain: this.config.get<string>('COOKIE_DOMAIN') } : {}) };
    res.clearCookie('sp_access', base);
    res.clearCookie('sp_refresh', base);
  }

  private async issueTokens(
    userId: string,
    email: string,
    role: RoleName,
    branchIds: string[],
    req: Request,
  ): Promise<TokenPair> {
    const expiresIn = this.config.get<number>('JWT_ACCESS_TTL')!;
    const payload: JwtPayload = { sub: userId, email, role, branchIds };
    const accessToken = this.jwt.sign(payload, {
      secret: this.config.get<string>('JWT_ACCESS_SECRET'),
      expiresIn,
    });
    const refreshToken = randomBytes(48).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.hashToken(refreshToken),
        expiresAt: new Date(Date.now() + this.config.get<number>('JWT_REFRESH_TTL')! * 1000),
        userAgent: this.userAgentOf(req),
        ipAddress: this.ipOf(req),
      },
    });
    return { accessToken, refreshToken, expiresIn };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private cookieOf(req: Request, name: string): string | undefined {
    const cookies = req.cookies as Record<string, string> | undefined;
    return cookies?.[name];
  }

  private ipOf(req: Request): string | undefined {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') return forwarded.split(',')[0]?.trim();
    return req.ip;
  }

  private userAgentOf(req: Request): string | undefined {
    const ua = req.headers['user-agent'];
    return Array.isArray(ua) ? ua[0] : ua;
  }

  private toSafeUser(user: {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    role: { name: RoleName };
    branches: Array<{ branchId: string; isPrimary: boolean; branch: { id: string; code: string; name: string } }>;
  }): SafeUser {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role.name,
      branchIds: user.branches.map((b) => b.branchId),
      branches: user.branches.map((b) => ({
        id: b.branch.id,
        code: b.branch.code,
        name: b.branch.name,
        isPrimary: b.isPrimary,
      })),
    };
  }
}
