import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsUUID, MaxLength } from 'class-validator';
import { IfPresent, PageQueryDto } from 'src/common/dto/page-query.dto';

export class UserOptionsQueryDto extends PageQueryDto {
  @IfPresent()
  @IsString()
  @MaxLength(200)
  @ApiPropertyOptional({ maxLength: 200 })
  search?: string;
}

export class RequestersQueryDto extends UserOptionsQueryDto {
  @IsUUID()
  @ApiProperty({ format: 'uuid' })
  branchId: string;
}
