import { ApiTags, ApiSecurity } from '@nestjs/swagger';
import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, Post, Req, UseGuards, UnauthorizedException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { createHash, randomBytes } from 'node:crypto';
import { Request } from 'express';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthGuard } from './auth.guard';
import { CsrfGuard } from './csrf.guard';
import { ActivatePatientDto, LoginDto, MfaCodeDto, MfaRecoveryDto, ReauthenticateDto } from './login.dto';
import { PasswordService } from './password.service';
import { User } from './user.schema';
import { ConfigService } from '@nestjs/config';
import { requestBinding } from './session-binding.middleware';
import { proxyConfiguration } from './proxy.config';
import { SESSION_ABSOLUTE_MS } from './session.config';
import { MfaService } from './mfa.service';
import { RecentAuthGuard } from './recent-auth.guard';

const AUTH_RATE_LIMIT = Math.max(1, Number.parseInt(process.env.AUTH_RATE_LIMIT || '5', 10) || 5);

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly passwords: PasswordService,
    private readonly mfa: MfaService,
    private readonly config: ConfigService,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  private async establishSession(req: Request, user: { id: string; sessionVersion: number }, mfaVerified: boolean) {
    await new Promise<void>((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
    const now = new Date();
    req.session.userId = user.id;
    req.session.sessionVersion = user.sessionVersion;
    Object.assign(req.session,
      requestBinding(req, this.config.getOrThrow<string>('SESSION_SECRET'), proxyConfiguration(this.config).mode), {
        bindingVersion: 3 as const,
        authenticatedAt: now.toISOString(),
        reauthenticatedAt: now.toISOString(),
        absoluteExpiresAt: new Date(now.getTime() + SESSION_ABSOLUTE_MS).toISOString(),
        ...(mfaVerified ? { mfaVerifiedAt: now.toISOString() } : {}),
      });
    req.session.csrfToken = randomBytes(32).toString('hex');
    await new Promise<void>((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
  }

  private async consumeTotp(user: { _id: unknown; mfaSecretEncrypted?: string }, code: string): Promise<void> {
    if (!user.mfaSecretEncrypted) throw new UnauthorizedException('MFA is not configured');
    const counter = this.mfa.verify(this.mfa.decrypt(user.mfaSecretEncrypted), code);
    if (counter === null) throw new UnauthorizedException('Invalid MFA code');
    const consumed = await this.users.updateOne({
      _id: user._id,
      $or: [{ mfaLastCounter: { $lt: counter } }, { mfaLastCounter: { $exists: false } }],
    }, { $set: { mfaLastCounter: counter } });
    if (!consumed.modifiedCount) throw new UnauthorizedException('MFA code has already been used');
  }

  @Get('csrf')
  csrf(@Req() req: Request) {
    if (!req.session.csrfToken) req.session.csrfToken = randomBytes(32).toString('hex');
    return { csrfToken: req.session.csrfToken };
  }

  @ApiSecurity('csrf')
  @Post('login')
  @HttpCode(200)
  @UseGuards(CsrfGuard, ThrottlerGuard)
  @Throttle({ default: { limit: AUTH_RATE_LIMIT, ttl: 60000 } })
  async login(@Body() body: LoginDto, @Req() req: Request) {
    const user = await this.users.findOne({ email: body.email.trim().toLowerCase() })
      .select('+passwordHash +mfaSecretEncrypted email role active sessionVersion mfaEnabled');
    if (!user || !user.active || !(await this.passwords.verify(user.passwordHash, body.password))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    if (user.mfaEnabled && user.role !== 'patient') {
      await new Promise<void>((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
      req.session.pendingMfaUserId = user.id;
      req.session.pendingMfaSessionVersion = user.sessionVersion;
      req.session.csrfToken = randomBytes(32).toString('hex');
      await new Promise<void>((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
      return { mfaRequired: true, csrfToken: req.session.csrfToken };
    }
    await this.establishSession(req, { id: user.id, sessionVersion: user.sessionVersion }, false);
    return {
      user: { id: user.id, email: user.email, role: user.role },
      csrfToken: req.session.csrfToken,
      mfaEnrollmentRequired: user.role !== 'patient' && !user.mfaEnabled,
    };
  }

  @ApiSecurity('csrf')
  @Post('mfa/verify')
  @HttpCode(200)
  @UseGuards(CsrfGuard, ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async verifyMfa(@Body() body: MfaCodeDto, @Req() req: Request) {
    const pendingId = req.session.pendingMfaUserId;
    const pendingVersion = req.session.pendingMfaSessionVersion;
    if (!pendingId || pendingVersion === undefined) throw new UnauthorizedException('MFA login is not pending');
    const user = await this.users.findOne({ _id: pendingId, active: true, sessionVersion: pendingVersion })
      .select('+mfaSecretEncrypted email role sessionVersion mfaEnabled');
    if (!user?.mfaEnabled) throw new UnauthorizedException('MFA login is not available');
    await this.consumeTotp(user, body.code);
    await this.establishSession(req, { id: user.id, sessionVersion: user.sessionVersion }, true);
    return { user: { id: user.id, email: user.email, role: user.role }, csrfToken: req.session.csrfToken };
  }

  @ApiSecurity('csrf')
  @Post('mfa/recover')
  @HttpCode(200)
  @UseGuards(CsrfGuard, ThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  async recoverMfa(@Body() body: MfaRecoveryDto, @Req() req: Request) {
    const pendingId = req.session.pendingMfaUserId;
    const pendingVersion = req.session.pendingMfaSessionVersion;
    if (!pendingId || pendingVersion === undefined) throw new UnauthorizedException('MFA login is not pending');
    const hash = this.mfa.recoveryHash(body.code);
    const user = await this.users.findOneAndUpdate({
      _id: pendingId, active: true, sessionVersion: pendingVersion, mfaRecoveryCodeHashes: hash,
    }, { $pull: { mfaRecoveryCodeHashes: hash } }, { new: true })
      .select('email role sessionVersion mfaEnabled');
    if (!user?.mfaEnabled) throw new UnauthorizedException('Invalid recovery code');
    await this.establishSession(req, { id: user.id, sessionVersion: user.sessionVersion }, true);
    await this.connection.db!.collection('AuditEvents').insertOne({
      action: 'mfa.recovery-used', actorId: user._id, createdAt: new Date(),
    });
    return { user: { id: user.id, email: user.email, role: user.role }, csrfToken: req.session.csrfToken };
  }

  @ApiSecurity('csrf')
  @Post('mfa/enrol')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard, RecentAuthGuard)
  async enrolMfa(@Req() req: Request) {
    const user = await this.users.findById(req.session.userId).select('email role mfaEnabled');
    if (!user || user.role === 'patient') throw new ForbiddenException('MFA enrolment is for staff accounts');
    if (user.mfaEnabled) throw new BadRequestException('MFA is already enabled');
    const secret = this.mfa.generateSecret();
    req.session.pendingMfaSecret = this.mfa.encrypt(secret);
    await new Promise<void>((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
    return { secret, provisioningUri: this.mfa.provisioningUri(user.email, secret) };
  }

  @ApiSecurity('csrf')
  @Post('mfa/confirm')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard, RecentAuthGuard)
  async confirmMfa(@Body() body: MfaCodeDto, @Req() req: Request) {
    if (!req.session.pendingMfaSecret) throw new BadRequestException('Start MFA enrolment first');
    const secret = this.mfa.decrypt(req.session.pendingMfaSecret);
    const counter = this.mfa.verify(secret, body.code);
    if (counter === null) throw new UnauthorizedException('Invalid MFA code');
    const recoveryCodes = this.mfa.recoveryCodes();
    const result = await this.users.updateOne({
      _id: req.session.userId, role: { $in: ['admin', 'dietitian'] }, mfaEnabled: { $ne: true },
    }, { $set: {
      mfaEnabled: true,
      mfaSecretEncrypted: req.session.pendingMfaSecret,
      mfaRecoveryCodeHashes: recoveryCodes.map(code => this.mfa.recoveryHash(code)),
      mfaLastCounter: counter,
    } });
    if (!result.modifiedCount) throw new BadRequestException('MFA cannot be enabled');
    delete req.session.pendingMfaSecret;
    req.session.mfaVerifiedAt = new Date().toISOString();
    await new Promise<void>((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
    await this.connection.db!.collection('AuditEvents').insertOne({
      action: 'mfa.enabled', actorId: new Types.ObjectId(req.session.userId!), createdAt: new Date(),
    });
    return { enabled: true, recoveryCodes };
  }

  @ApiSecurity('csrf')
  @Post('reauthenticate')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard, ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async reauthenticate(@Body() body: ReauthenticateDto, @Req() req: Request) {
    const user = await this.users.findById(req.session.userId)
      .select('+passwordHash +mfaSecretEncrypted email role active sessionVersion mfaEnabled');
    if (!user?.active || !(await this.passwords.verify(user.passwordHash, body.password))) {
      throw new UnauthorizedException('Invalid password');
    }
    if (user.mfaEnabled) {
      if (!body.totpCode) throw new UnauthorizedException('MFA code required');
      await this.consumeTotp(user, body.totpCode);
    }
    await this.establishSession(req, { id: user.id, sessionVersion: user.sessionVersion }, Boolean(user.mfaEnabled));
    return { ok: true, csrfToken: req.session.csrfToken };
  }

  @ApiSecurity('csrf')
  @Post('activate')
  @HttpCode(200)
  @UseGuards(CsrfGuard, ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async activate(@Body() body: ActivatePatientDto) {
    // Password is hashed before the token is consumed to avoid burning valid tokens
    // when Argon2 fails. Token is claimed atomically; replay is rejected.
    const tokenHash = createHash('sha256').update(body.token).digest('hex');
    const now = new Date();
    const condition = {
      tokenHash, purpose: 'patient-invite', expiresAt: { $gt: now }, usedAt: { $exists: false },
    };
    const pending = await this.connection.db!.collection('AccountTokens').findOne(condition);
    if (!pending) throw new UnauthorizedException('Invalid or expired invitation');
    const hash = await this.passwords.hash(body.password);
    const token = await this.connection.db!.collection('AccountTokens').findOneAndUpdate(
      condition, { $set: { usedAt: new Date() } }, { returnDocument: 'before' });
    if (!token) throw new UnauthorizedException('Invalid or expired invitation');
    const result = await this.users.updateOne({
      _id: token.userId, role: 'patient', active: false, deletedAt: { $exists: false },
    }, { $set: { passwordHash: hash, active: true }, $inc: { sessionVersion: 1 } });
    if (!result.matchedCount) throw new UnauthorizedException('Invitation cannot be activated');
    await this.connection.db!.collection('AuditEvents').insertOne({
      action: 'patient.activated', patientId: token.userId, resourceId: token._id, createdAt: now,
    });
    return { ok: true };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async me(@Req() req: Request) {
    const user = await this.users.findById(req.session.userId).select('email role').lean();
    if (!user) throw new UnauthorizedException();
    return { user: { id: String(user._id), email: user.email, role: user.role } };
  }

  @ApiSecurity('csrf')
  @Post('logout')
  @HttpCode(204)
  @UseGuards(CsrfGuard)
  async logout(@Req() req: Request) {
    await new Promise<void>((resolve, reject) => req.session.destroy(err => err ? reject(err) : resolve()));
  }
}
