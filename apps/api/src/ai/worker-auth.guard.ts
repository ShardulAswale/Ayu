import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Request } from 'express';

export type WorkerRequest = Request & { aiWorkerId?: string };

@Injectable()
export class WorkerAuthGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<WorkerRequest>();
    const match = /^Bearer ([a-zA-Z0-9_-]{1,64})\.([a-zA-Z0-9_-]{32,256})$/.exec(req.header('authorization') || '');
    if (!match) throw new UnauthorizedException();
    const configured = (this.config.get<string>('AI_WORKER_TOKENS') || '').split(',')
      .map(value => value.trim()).filter(Boolean);
    const record = configured.find(value => value.startsWith(`${match[1]}:`));
    if (!record) throw new UnauthorizedException();
    const expected = Buffer.from(record.slice(record.indexOf(':') + 1), 'hex');
    const actual = Buffer.from(createHash('sha256').update(match[2]).digest('hex'), 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw new UnauthorizedException();
    req.aiWorkerId = match[1];
    return true;
  }
}
