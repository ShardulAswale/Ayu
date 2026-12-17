import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';

export const MFA_STEP_UP_MS = 15 * 60 * 1000;

@Injectable()
export class MfaStepUpGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const timestamp = Date.parse(req.session?.mfaVerifiedAt || '');
    if (!Number.isFinite(timestamp) || Date.now() - timestamp > MFA_STEP_UP_MS) {
      throw new UnauthorizedException('MFA verification required');
    }
    return true;
  }
}
