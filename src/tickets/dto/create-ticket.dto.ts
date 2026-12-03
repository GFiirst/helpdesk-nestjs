import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsString, IsUUID, MaxLength, Matches } from 'class-validator';
import { IfPresent } from 'src/common/dto/page-query.dto';
import { TicketPriority } from '../enums/ticket-priority';

export class CreateTicketDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(200)
  @ApiProperty({ maxLength: 200, minLength: 1 })
  title: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(5000)
  @ApiProperty({ minLength: 1, maxLength: 5000 })
  description: string;

  @IsUUID()
  @ApiProperty({ format: 'uuid' })
  branchId: string;

  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  requesterId?: string;

  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  categoryId?: string;

  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  teamId?: string;

  @IfPresent()
  @IsEnum(TicketPriority)
  @ApiPropertyOptional({ enum: TicketPriority })
  priority?: TicketPriority;

  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  relatedTicketId?: string;

  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  slaPolicyId?: string;
}
