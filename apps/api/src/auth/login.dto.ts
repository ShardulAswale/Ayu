import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsMongoId, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @IsEmail()
  @MaxLength(254)
  @ApiProperty({})
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  @ApiProperty({})
  password!: string;
}

export class ReauthenticateDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  @ApiProperty({})
  password!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/)
  @ApiPropertyOptional({})
  totpCode?: string;
}

export class MfaCodeDto {
  @IsString()
  @Matches(/^\d{6}$/)
  @ApiProperty({})
  code!: string;
}

export class MfaRecoveryDto {
  @IsString()
  @MinLength(20)
  @MaxLength(32)
  @ApiProperty({})
  code!: string;
}

export class MfaResetDto {
  @IsMongoId()
  @ApiProperty({})
  userId!: string;
}

/** One-time patient invitation activation. */
export class ActivatePatientDto {
  @IsString()
  @MinLength(40)
  @MaxLength(128)
  @ApiProperty({})
  token!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  @ApiProperty({})
  password!: string;
}
