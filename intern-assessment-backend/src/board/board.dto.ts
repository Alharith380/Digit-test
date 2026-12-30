import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { OmitType, PartialType } from '@nestjs/mapped-types';

export const TASK_STATUSES = ['todo', 'in_progress', 'done'];

export class ProjectInput {
  @IsString() @Length(1, 150) name: string;
}

export class TaskInput {
  @IsInt() @Min(1) projectId: number;
  @IsString() @Length(1, 200) title: string;
  @ValidateIf((_, v) => v !== undefined) @IsString() @MaxLength(2000) description?: string;
  @ValidateIf((_, v) => v !== undefined) @IsIn(TASK_STATUSES) status?: string;
  @ValidateIf((_, v) => v !== undefined) @IsIn(['low', 'normal', 'high']) priority?: string;
  @IsOptional() @IsInt() @Min(1) assigneeId?: number | null;
  @IsOptional() @IsNumber() @Min(0) estimatedHours?: number | null;
}



export class TaskPatch extends PartialType(OmitType(TaskInput, ['projectId']), { skipNullProperties: false }) {}

export class ProjectListQuery {
  @IsOptional()
  @Transform(({ value }) => value === 'true' ? true : value === 'false' ? false : value)
  @IsBoolean() archived = false;
}

export class PageQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsOptional() @IsIn(TASK_STATUSES) status?: string;
  @IsOptional() @IsString() @Length(1, 200) search?: string;
}
