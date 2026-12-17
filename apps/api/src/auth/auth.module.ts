import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RolesGuard } from './roles.guard';
import { PatientAccessService } from './patient-access.service';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { CsrfGuard } from './csrf.guard';
import { PasswordService } from './password.service';
import { User, UserSchema } from './user.schema';
import { RecentAuthGuard } from './recent-auth.guard';
import { MfaService } from './mfa.service';
import { MfaStepUpGuard } from './mfa.guard';

@Module({
  imports: [MongooseModule.forFeature([{ name: User.name, schema: UserSchema }])],
  controllers: [AuthController],
  providers: [PasswordService, MfaService, AuthGuard, CsrfGuard, RolesGuard, RecentAuthGuard, MfaStepUpGuard, PatientAccessService],
  exports: [PasswordService, MfaService, AuthGuard, RolesGuard, RecentAuthGuard, MfaStepUpGuard, PatientAccessService, MongooseModule],
})
export class AuthModule {}
