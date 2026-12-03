import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { PrismaService } from '@/database/prisma.service';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  branchIds: string[];
  iat?: number;
  exp?: number;
}

const cookieExtractor = (req: Request | undefined): string | null => {
  const cookies = req?.cookies as Record<string, string> | undefined;
  return cookies?.sp_access ?? null;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        cookieExtractor,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { role: true, branches: { include: { branch: true } } },
    });
    if (!user || !user.isActive) throw new UnauthorizedException('Akun tidak aktif');
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role.name,
      branchIds: user.branches.map((link) => link.branchId),
    };
  }
}
