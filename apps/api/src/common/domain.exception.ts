import { BadRequestException, ConflictException, HttpException, HttpStatus } from '@nestjs/common';

export interface DomainErrorPayload {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export class DomainException extends HttpException {
  constructor(message: string, code = 'BUSINESS_RULE_VIOLATION', status = HttpStatus.UNPROCESSABLE_ENTITY, details?: unknown) {
    super({ code, message, details }, status);
  }
}

export class ConflictDomainException extends DomainException {
  constructor(message: string, code = 'CONFLICT', details?: unknown) {
    super(message, code, HttpStatus.CONFLICT, details);
  }
}

export class BadRequestDomainException extends DomainException {
  constructor(message: string, code = 'BAD_REQUEST', details?: unknown) {
    super(message, code, HttpStatus.BAD_REQUEST, details);
  }
}

export { BadRequestException, ConflictException };
