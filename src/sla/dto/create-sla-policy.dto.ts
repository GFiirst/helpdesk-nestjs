import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsInt, IsNotEmpty, IsString, Max, MaxLength, Min } from 'class-validator';
import { IfPresent } from 'src/common/dto/page-query.dto';
import { TicketPriority } from 'src/tickets/enums/ticket-priority';

export class CreateSlaPolicyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @ApiProperty({ maxLength: 120, minLength: 1 })
  name: string;

  @IsEnum(TicketPriority)
  @ApiProperty({ enum: TicketPriority })
  priority: TicketPriority;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  @ApiProperty({ type: Number, minimum: 1 })
  resolutionMinutes: number;

  @IfPresent()
  @IsBoolean()
  @ApiPropertyOptional()
  isActive?: boolean;
}
