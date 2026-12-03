import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';

interface ErrorBody {
  success: false;
  error: { code: string; message: string; details?: unknown };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: ErrorBody = {
      success: false,
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Terjadi kesalahan pada server' },
    };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        body = { success: false, error: { code: 'HTTP_ERROR', message: res } };
      } else {
        const payload = res as Record<string, unknown>;
        const nested = payload.error as Record<string, unknown> | undefined;
        const code = (nested?.code as string) ?? (payload.code as string) ?? 'HTTP_ERROR';
        const message =
          (nested?.message as string) ??
          (typeof payload.message === 'string' ? payload.message : 'Permintaan tidak valid');
        const details = nested?.details ?? payload.details;
        body = {
          success: false,
          error: { code, message, ...(details ? { details } : {}) },
        };
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const mapped = this.mapPrismaError(exception);
      status = mapped.status;
      body = { success: false, error: mapped.error };
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = HttpStatus.BAD_REQUEST;
      body = {
        success: false,
        error: { code: 'INVALID_QUERY', message: 'Parameter kueri tidak valid' },
      };
    } else {
      this.logger.error(
        `${request.method} ${request.url} :: ${exception instanceof Error ? exception.stack : String(exception)}`,
      );
    }

    response.status(status).json(body);
  }

  private mapPrismaError(error: Prisma.PrismaClientKnownRequestError): {
    status: number;
    error: ErrorBody['error'];
  } {
    const meta = (error.meta ?? {}) as Record<string, unknown>;
    switch (error.code) {
      case 'P2002': {
        const target = Array.isArray(meta.target) ? (meta.target as string[]).join(', ') : 'field';
        return {
          status: HttpStatus.CONFLICT,
          error: { code: 'DUPLICATE_VALUE', message: `Nilai sudah digunakan (${target})`, details: meta },
        };
      }
      case 'P2025':
        return {
          status: HttpStatus.NOT_FOUND,
          error: { code: 'NOT_FOUND', message: 'Data tidak ditemukan' },
        };
      case 'P2003':
        return {
          status: HttpStatus.CONFLICT,
          error: { code: 'FOREIGN_KEY_CONSTRAINT', message: 'Data masih digunakan oleh data lain' },
        };
      case 'P2014':
        return {
          status: HttpStatus.CONFLICT,
          error: { code: 'RELATION_CONFLICT', message: 'Relasi data tidak valid' },
        };
      default:
        return {
          status: HttpStatus.BAD_REQUEST,
          error: { code: error.code, message: 'Operasi database gagal', details: meta },
        };
    }
  }
}
