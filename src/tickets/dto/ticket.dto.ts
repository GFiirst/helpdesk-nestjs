import { ApiProperty, ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsEnum, IsNotEmpty, IsString, IsUUID, MaxLength, ValidateIf, Matches } from 'class-validator';
import { IfPresent, PageQueryDto, QueryBoolean } from 'src/common/dto/page-query.dto';
import { TicketPriority } from '../enums/ticket-priority';
import { TicketStatus } from '../enums/ticket-status';
import { TicketPendingReason } from '../enums/ticket-pending-reason';
import { TicketEventType } from '../enums/ticket-event-type';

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
  @ApiProperty({ minLength: 1 })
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

export class UpdateTicketDto extends PartialType(PickType(CreateTicketDto, ['title', 'description'] as const), {
  skipNullProperties: false,
}) {
  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  categoryId?: string | null;
}

export class TicketAssignmentDto {
  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  teamId?: string | null;

  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  assignedToId?: string | null;
}

export class ReasonDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(1000)
  @ApiProperty({ minLength: 1 })
  reason: string;
}

export class WaitTicketDto extends ReasonDto {
  @IsEnum(TicketPendingReason)
  @ApiProperty({ enum: TicketPendingReason })
  pendingReason: TicketPendingReason;
}

export class ResolveTicketDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @ApiProperty({ minLength: 1 })
  resolution: string;
}

export class ChangeTicketPriorityDto extends ReasonDto {
  @IsEnum(TicketPriority)
  @ApiProperty({ enum: TicketPriority })
  priority: TicketPriority;
}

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

export class HistoryQueryDto extends PageQueryDto {
  @IfPresent()
  @IsEnum(TicketEventType)
  @ApiPropertyOptional({ enum: TicketEventType })
  eventType?: TicketEventType;
}
