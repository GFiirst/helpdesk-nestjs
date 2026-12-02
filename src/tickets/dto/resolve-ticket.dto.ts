import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

export class ResolveTicketDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @ApiProperty({ minLength: 1 })
  resolution: string;
}
