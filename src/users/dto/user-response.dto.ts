import { ApiProperty } from '@nestjs/swagger';
import { UserRoles } from 'src/roles/enums/user-roles';

export class UserProfileDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ maxLength: 200 })
  name: string;

  @ApiProperty({ format: 'email', maxLength: 255 })
  email: string;

  @ApiProperty({ enum: UserRoles, isArray: true })
  roles: UserRoles[];
}

export class UserOptionsPageDto {
  @ApiProperty({ type: [UserProfileDto] })
  items: UserProfileDto[];

  @ApiProperty({ minimum: 1 })
  page: number;

  @ApiProperty({ minimum: 1, maximum: 100 })
  pageSize: number;

  @ApiProperty({ minimum: 0 })
  totalItems: number;

  @ApiProperty({ minimum: 0 })
  totalPages: number;
}

export class SelfProfileUpdateResultDto {
  @ApiProperty({ type: UserProfileDto })
  profile: UserProfileDto;

  @ApiProperty()
  reauthenticationRequired: boolean;
}
