import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsEmail, IsNotEmpty, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateUserDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  @ApiProperty({ example: 'Maria Silva', maxLength: 200 })
  name: string;

  @IsEmail()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @MaxLength(255, { message: 'The email cannot exceed 255 characters' })
  @ApiProperty({ example: 'user@example.com', maxLength: 255 })
  email: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(5, { message: 'The password must contain at least 5 characters' })
  @MaxLength(100, { message: 'The password cannot exceed 100 characters' })
  @ApiProperty({ example: 'strong-password', minLength: 5, maxLength: 100, writeOnly: true })
  password: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  @ApiProperty({ type: [String], format: 'uuid', minItems: 1, uniqueItems: true })
  branches: string[];
}
