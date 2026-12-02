import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsString, IsUUID, ValidateIf } from 'class-validator';
import { CreateTicketCategoryDto } from './create-ticket-category.dto';

export class UpdateTicketCategoryDto extends PartialType(
  OmitType(CreateTicketCategoryDto, ['description', 'parentId', 'defaultTeamId'] as const),
  { skipNullProperties: false },
) {
  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  parentId?: string | null;

  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  defaultTeamId?: string | null;
  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsString()
  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;
}
