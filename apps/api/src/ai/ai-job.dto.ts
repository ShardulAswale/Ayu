import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class WorkerObservationDto {
  @IsString() @MaxLength(120) name!: string;
  @IsArray() @ArrayMaxSize(3) @IsString({ each: true }) @MaxLength(120, { each: true }) alternatives!: string[];
  @IsIn(['low','medium','high']) uncertainty!: 'low' | 'medium' | 'high';
  @IsOptional() @IsNumber() @Min(0) @Max(1) modelScore?: number;
  @IsOptional() @IsIn(['top-left','top','top-right','left','centre','right','bottom-left','bottom','bottom-right']) location?: string;
  @IsOptional() @IsInt() @Min(1) @Max(100) visibleCountHint?: number;
}

export class WorkerResultDto {
  @IsString() @MaxLength(120) model!: string;
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => WorkerObservationDto)
  observations!: WorkerObservationDto[];
}
