import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { TicketPendingReason } from '../enums/ticket-pending-reason';
import { ReasonDto } from './reason.dto';

export class WaitTicketDto extends ReasonDto {
  @IsEnum(TicketPendingReason)
  @ApiProperty({ enum: TicketPendingReason })
  pendingReason: TicketPendingReason;
}
