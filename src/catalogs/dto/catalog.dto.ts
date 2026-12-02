import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsInt, IsNotEmpty, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { CatalogQueryDto, IfPresent } from 'src/common/dto/page-query.dto';
import { TicketPriority } from 'src/tickets/enums/ticket-priority';

export class CreateSupportTeamDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @ApiProperty({ maxLength: 120, minLength: 1 })
  name: string;

  @IfPresent()
  @IsString()
  @ApiPropertyOptional()
  description?: string;

  @IfPresent()
  @IsBoolean()
  @ApiPropertyOptional()
  isActive?: boolean;
}

export class UpdateSupportTeamDto extends PartialType(OmitType(CreateSupportTeamDto, ['description'] as const), {
  skipNullProperties: false,
}) {
  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsString()
  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;
}

export class CreateTicketCategoryDto extends CreateSupportTeamDto {
  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  parentId?: string;

  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  defaultTeamId?: string;
}

export class UpdateTicketCategoryDto extends UpdateSupportTeamDto {
  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  parentId?: string | null;

  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  defaultTeamId?: string | null;
}

export class CreateSlaPolicyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @ApiProperty({ maxLength: 120, minLength: 1 })
  name: string;

  @IsEnum(TicketPriority)
  @ApiProperty({ enum: TicketPriority })
  priority: TicketPriority;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  @ApiProperty({ type: Number, minimum: 1 })
  resolutionMinutes: number;

  @IfPresent()
  @IsBoolean()
  @ApiPropertyOptional()
  isActive?: boolean;
}

export class UpdateSlaPolicyDto extends PartialType(CreateSlaPolicyDto, { skipNullProperties: false }) {}

export class SlaPolicyQueryDto extends CatalogQueryDto {
  @IfPresent()
  @IsEnum(TicketPriority)
  @ApiPropertyOptional({ enum: TicketPriority })
  priority?: TicketPriority;
}
