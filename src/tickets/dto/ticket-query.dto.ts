import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsEnum, IsString, IsUUID, MaxLength } from 'class-validator';
import { IfPresent, PageQueryDto, QueryBoolean } from 'src/common/dto/page-query.dto';
import { TicketPriority } from '../enums/ticket-priority';
import { TicketStatus } from '../enums/ticket-status';

export class TicketQueryDto extends PageQueryDto {
  @IfPresent()
  @IsEnum(TicketStatus)
  @ApiPropertyOptional({ enum: TicketStatus })
  status?: TicketStatus;

  @IfPresent()
  @IsEnum(TicketPriority)
  @ApiPropertyOptional({ enum: TicketPriority })
  priority?: TicketPriority;

  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  teamId?: string;

  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  assignedToId?: string;

  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  requesterId?: string;

  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  branchId?: string;

  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  categoryId?: string;

  @IfPresent()
  @QueryBoolean()
  @IsBoolean()
  @ApiPropertyOptional()
  unassigned?: boolean;

  @IfPresent()
  @IsString()
  @MaxLength(200)
  @ApiPropertyOptional()
  search?: string;

  @IfPresent()
  @IsDateString()
  @ApiPropertyOptional({ format: 'date-time' })
  createdFrom?: string;

  @IfPresent()
  @IsDateString()
  @ApiPropertyOptional({ format: 'date-time' })
  createdTo?: string;

  @IfPresent()
  @QueryBoolean()
  @IsBoolean()
  @ApiPropertyOptional()
  isOverdue?: boolean;
}
