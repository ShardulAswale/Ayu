import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';

export const RECENT_AUTH_MS = 15 * 60 * 1000;

@Injectable()
export class RecentAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const timestamp = Date.parse(req.session?.reauthenticatedAt || '');
    if (!Number.isFinite(timestamp) || Date.now() - timestamp > RECENT_AUTH_MS) {
      throw new UnauthorizedException('Reauthentication required');
    }
    return true;
  }
}
