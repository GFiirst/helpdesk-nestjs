import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { IfPresent, PageQueryDto } from 'src/common/dto/page-query.dto';
import { TicketEventType } from '../enums/ticket-event-type';

export class HistoryQueryDto extends PageQueryDto {
  @IfPresent()
  @IsEnum(TicketEventType)
  @ApiPropertyOptional({ enum: TicketEventType })
  eventType?: TicketEventType;
}
