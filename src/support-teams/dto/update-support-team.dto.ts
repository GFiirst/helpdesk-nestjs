import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsString, ValidateIf } from 'class-validator';
import { CreateSupportTeamDto } from './create-support-team.dto';

export class UpdateSupportTeamDto extends PartialType(OmitType(CreateSupportTeamDto, ['description'] as const), {
  skipNullProperties: false,
}) {
  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsString()
  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;
}
