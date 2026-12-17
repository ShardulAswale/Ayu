import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsMongoId, IsNumber, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';

export class MealTemplateComponentDto {
  @IsIn(['food','recipe']) recordType!: 'food' | 'recipe';
  @IsMongoId() recordId!: string;
  @IsNumber() @Min(0.000001) amount!: number;
  @IsIn(['grams','pieces','bowls','servings']) unit!: 'grams' | 'pieces' | 'bowls' | 'servings';
  @IsOptional() @IsString() @MaxLength(120) portionId?: string;
}

export class CreateMealTemplateDto {
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30)
  @ValidateNested({ each: true }) @Type(() => MealTemplateComponentDto)
  components!: MealTemplateComponentDto[];
}

export class RecognitionNutritionDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30)
  @ValidateNested({ each: true }) @Type(() => MealTemplateComponentDto)
  components!: MealTemplateComponentDto[];
}

export class ApplyMealTemplateDto {
  @IsMongoId() templateId!: string;
  @IsMongoId() patientId!: string;
  @IsString() @MaxLength(160) title!: string;
  @IsDateString() plannedAt!: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}
