import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import { IfPresent } from 'src/common/dto/page-query.dto';

export class UpdateSelfProfileDto {
  @IfPresent()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  @ApiPropertyOptional({ minLength: 1, maxLength: 200 })
  name?: string;

  @IfPresent()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(255)
  @ApiPropertyOptional({ format: 'email', maxLength: 255 })
  email?: string;

  @IfPresent()
  @IsString()
  @MinLength(5)
  @MaxLength(100)
  @ApiPropertyOptional({ minLength: 5, maxLength: 100, writeOnly: true })
  newPassword?: string;
}
