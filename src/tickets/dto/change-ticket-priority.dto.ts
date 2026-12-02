import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { TicketPriority } from '../enums/ticket-priority';
import { ReasonDto } from './reason.dto';

export class ChangeTicketPriorityDto extends ReasonDto {
  @IsEnum(TicketPriority)
  @ApiProperty({ enum: TicketPriority })
  priority: TicketPriority;
}
