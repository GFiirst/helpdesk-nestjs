import { OmitType, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsInt, IsNotEmpty, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { CatalogQueryDto, IfPresent } from 'src/common/dto/page-query.dto';
import { TicketPriority } from 'src/tickets/enums/ticket-priority';

export class CreateSupportTeamDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IfPresent()
  @IsString()
  description?: string;

  @IfPresent()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSupportTeamDto extends PartialType(OmitType(CreateSupportTeamDto, ['description'] as const), {
  skipNullProperties: false,
}) {
  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsString()
  description?: string | null;
}

export class CreateTicketCategoryDto extends CreateSupportTeamDto {
  @IfPresent()
  @IsUUID()
  parentId?: string;

  @IfPresent()
  @IsUUID()
  defaultTeamId?: string;
}

export class UpdateTicketCategoryDto extends UpdateSupportTeamDto {
  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsUUID()
  parentId?: string | null;

  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsUUID()
  defaultTeamId?: string | null;
}

export class CreateSlaPolicyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsEnum(TicketPriority)
  priority: TicketPriority;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  resolutionMinutes: number;

  @IfPresent()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSlaPolicyDto extends PartialType(CreateSlaPolicyDto, { skipNullProperties: false }) {}

export class SlaPolicyQueryDto extends CatalogQueryDto {
  @IfPresent()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;
}
