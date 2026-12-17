import { IsBoolean, IsDateString, IsIn, IsInt, IsMongoId, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class NutritionTargetsDto {
  @IsNumber() @Min(800) @Max(5000) calories!: number;
  @IsNumber() @Min(10) @Max(300) protein!: number;
  @IsNumber() @Min(20) @Max(800) carbohydrate!: number;
  @IsNumber() @Min(10) @Max(250) fat!: number;
  @IsNumber() @Min(0) @Max(100) fibre!: number;
}

export class GeneratePlanDto {
  @IsMongoId() patientId!: string;
  @IsDateString() startDate!: string;
  @IsInt() @Min(1) @Max(7) days!: number;
  @IsOptional() @IsInt() @Min(1) @Max(3) mealsPerDay = 3;
}

export class TargetSuggestionDto {
  @IsInt() @Min(18) @Max(120) age!: number;
  @IsIn(['male','female']) sex!: 'male' | 'female';
  @IsNumber() @Min(30) @Max(350) weightKg!: number;
  @IsNumber() @Min(120) @Max(230) heightCm!: number;
  @IsIn([1.49, 1.63, 1.78]) activityFactor!: 1.49 | 1.63 | 1.78;
  @IsBoolean() clinicalExclusion!: boolean;
}
