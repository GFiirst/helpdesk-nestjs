import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsString, IsUUID, Matches } from 'class-validator';
import { IfPresent } from 'src/common/dto/page-query.dto';

export class CreateTicketCommentDto {
  @IsString()
  @Matches(/\S/)
  @ApiProperty({ minLength: 1 })
  content: string;

  @IfPresent()
  @IsBoolean()
  @ApiPropertyOptional()
  isInternal?: boolean;
}

export class UploadTicketAttachmentDto {
  @IfPresent()
  @IsUUID()
  @ApiPropertyOptional({ format: 'uuid' })
  commentId?: string;
}
