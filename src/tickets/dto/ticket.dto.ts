import { PartialType, PickType } from '@nestjs/swagger';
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
  title: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  description: string;

  @IsUUID()
  branchId: string;

  @IfPresent()
  @IsUUID()
  requesterId?: string;

  @IfPresent()
  @IsUUID()
  categoryId?: string;

  @IfPresent()
  @IsUUID()
  teamId?: string;

  @IfPresent()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;

  @IfPresent()
  @IsUUID()
  relatedTicketId?: string;

  @IfPresent()
  @IsUUID()
  slaPolicyId?: string;
}

export class UpdateTicketDto extends PartialType(PickType(CreateTicketDto, ['title', 'description'] as const), {
  skipNullProperties: false,
}) {
  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsUUID()
  categoryId?: string | null;
}

export class TicketAssignmentDto {
  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsUUID()
  teamId?: string | null;

  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsUUID()
  assignedToId?: string | null;
}

export class ReasonDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(1000)
  reason: string;
}

export class WaitTicketDto extends ReasonDto {
  @IsEnum(TicketPendingReason)
  pendingReason: TicketPendingReason;
}

export class ResolveTicketDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  resolution: string;
}

export class ChangeTicketPriorityDto extends ReasonDto {
  @IsEnum(TicketPriority)
  priority: TicketPriority;
}

export class TicketQueryDto extends PageQueryDto {
  @IfPresent()
  @IsEnum(TicketStatus)
  status?: TicketStatus;

  @IfPresent()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;

  @IfPresent()
  @IsUUID()
  teamId?: string;

  @IfPresent()
  @IsUUID()
  assignedToId?: string;

  @IfPresent()
  @IsUUID()
  requesterId?: string;

  @IfPresent()
  @IsUUID()
  branchId?: string;

  @IfPresent()
  @IsUUID()
  categoryId?: string;

  @IfPresent()
  @QueryBoolean()
  @IsBoolean()
  unassigned?: boolean;

  @IfPresent()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IfPresent()
  @IsDateString()
  createdFrom?: string;

  @IfPresent()
  @IsDateString()
  createdTo?: string;

  @IfPresent()
  @QueryBoolean()
  @IsBoolean()
  isOverdue?: boolean;
}

export class HistoryQueryDto extends PageQueryDto {
  @IfPresent()
  @IsEnum(TicketEventType)
  eventType?: TicketEventType;
}
