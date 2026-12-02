import { IsBoolean, IsString, IsUUID, Matches } from 'class-validator';
import { IfPresent } from 'src/common/dto/page-query.dto';

export class CreateTicketCommentDto {
  @IsString()
  @Matches(/\S/)
  content: string;

  @IfPresent()
  @IsBoolean()
  isInternal?: boolean;
}

export class UploadTicketAttachmentDto {
  @IfPresent()
  @IsUUID()
  commentId?: string;
}
