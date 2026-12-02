import { ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { IsUUID, ValidateIf } from 'class-validator';
import { CreateTicketDto } from './create-ticket.dto';

export class UpdateTicketDto extends PartialType(PickType(CreateTicketDto, ['title', 'description'] as const), {
  skipNullProperties: false,
}) {
  @ValidateIf((_object, value: unknown) => value !== undefined && value !== null)
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  categoryId?: string | null;
}
