import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { CatalogQueryDto, IfPresent } from 'src/common/dto/page-query.dto';
import { TicketPriority } from 'src/tickets/enums/ticket-priority';

export class SlaPolicyQueryDto extends CatalogQueryDto {
  @IfPresent()
  @IsEnum(TicketPriority)
  @ApiPropertyOptional({ enum: TicketPriority })
  priority?: TicketPriority;
}
