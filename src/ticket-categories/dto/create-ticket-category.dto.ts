import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';
import { IfPresent } from 'src/common/dto/page-query.dto';

export class CreateTicketCategoryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @ApiProperty({ maxLength: 120, minLength: 1 })
  name: string;

  @IfPresent()
  @IsString()
  @MaxLength(1000)
  @ApiPropertyOptional({ maxLength: 1000 })
  description?: string;

  @IfPresent()
  @IsBoolean()
  @ApiPropertyOptional()
  isActive?: boolean;

  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  parentId?: string;

  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  defaultTeamId?: string;
}
