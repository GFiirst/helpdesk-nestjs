import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { IfPresent } from 'src/common/dto/page-query.dto';

export class UploadTicketAttachmentDto {
  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  commentId?: string;
}
