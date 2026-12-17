import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Request } from 'express';
import { ROLES_KEY } from './roles.decorator';
import { User, UserRole } from './user.schema';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(), context.getClass(),
    ]);
    if (!required?.length) throw new ForbiddenException('Role policy required');
    const request = context.switchToHttp().getRequest<Request>();
    const { userId, sessionVersion } = request.session || {};
    if (!userId || sessionVersion === undefined) throw new UnauthorizedException();
    const user = await this.users.findById(userId).select('active role sessionVersion mfaEnabled').lean();
    if (!user?.active || user.sessionVersion !== sessionVersion) throw new UnauthorizedException();
    if (!required.includes(user.role)) throw new ForbiddenException();
    if (this.config.get<string>('STAFF_MFA_ENFORCED') === 'true' && user.role !== 'patient') {
      if (!user.mfaEnabled) throw new ForbiddenException('Staff MFA enrolment required');
      if (!request.session.mfaVerifiedAt) throw new UnauthorizedException('MFA verification required');
    }
    return true;
  }
}
