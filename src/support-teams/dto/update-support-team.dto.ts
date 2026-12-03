import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsString, MaxLength, ValidateIf } from 'class-validator';
import { CreateSupportTeamDto } from './create-support-team.dto';

export class UpdateSupportTeamDto extends PartialType(OmitType(CreateSupportTeamDto, ['description'] as const), {
  skipNullProperties: false,
}) {
  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(1000)
  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 1000 })
  description?: string | null;
}
