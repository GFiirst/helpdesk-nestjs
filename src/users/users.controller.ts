import { UserProfileDto, UserOptionsPageDto, SelfProfileUpdateResultDto } from './dto/user-response.dto';
import { Body, Controller, Get, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { CurrentUserService } from 'src/auth/current-user/current-user.service';
import { AuthRequest } from 'src/auth/interfaces/auth-request.interface';
import { AppAbility, CheckPolicies } from 'src/casl/decorators/check-policies.decorator';
import { Action } from 'src/casl/enums/casl-action';
import { UserRoles } from 'src/roles/enums/user-roles';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateSelfProfileDto } from './dto/update-self-profile.dto';
import { RequestersQueryDto } from './dto/user-options-query.dto';
import { UsersService } from './users.service';
import { UserOptionsService } from './user-options.service';

@ApiTags('Users')
@ApiCookieAuth()
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly userOptionsService: UserOptionsService,
    private readonly currentUser: CurrentUserService,
    private readonly config: ConfigService,
  ) {}

  @Get('requesters')
  @ApiOkResponse({ type: UserOptionsPageDto })
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Create, 'ticket_on_behalf'))
  requesters(@Query() query: RequestersQueryDto) {
    return this.userOptionsService.requesters(query, this.currentUser);
  }

  @Get('me')
  @ApiOkResponse({ type: UserProfileDto })
  me(@Req() request: AuthRequest) {
    return this.usersService.toProfile(request.user!);
  }

  @Patch('me')
  @ApiOkResponse({ type: SelfProfileUpdateResultDto })
  async updateMe(@Body() dto: UpdateSelfProfileDto, @Req() request: AuthRequest, @Res({ passthrough: true }) response: Response) {
    const result = await this.usersService.updateSelf(this.currentUser.userId, dto, request.authenticatedAt);
    if (result.reauthenticationRequired) {
      const options = { httpOnly: true, secure: this.config.getOrThrow<boolean>('COOKIE_SECURE'), sameSite: 'strict' as const, path: '/' };
      response.clearCookie('access_token', options);
      response.clearCookie('refresh_token', options);
    }
    return result;
  }
}

@ApiTags('Users')
@ApiCookieAuth()
@Controller('user')
export class UserProvisioningController {
  constructor(
    private readonly usersService: UsersService,
    private readonly currentUser: CurrentUserService,
  ) {}

  @Post('requester')
  @ApiCreatedResponse({ description: 'User created with the route-defined role' })
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Create, 'user'))
  requester(@Body() dto: CreateUserDto) {
    return this.usersService.createUser(dto, UserRoles.USER, this.currentUser);
  }

  @Post('agent')
  @ApiCreatedResponse({ description: 'User created with the route-defined role' })
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Create, 'user'))
  agent(@Body() dto: CreateUserDto) {
    return this.usersService.createUser(dto, UserRoles.AGENT, this.currentUser);
  }

  @Post('manager')
  @ApiCreatedResponse({ description: 'User created with the route-defined role' })
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Create, 'user'))
  manager(@Body() dto: CreateUserDto) {
    return this.usersService.createUser(dto, UserRoles.MANAGER, this.currentUser);
  }

  @Post('admin')
  @ApiCreatedResponse({ description: 'User created with the route-defined role' })
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Create, 'user'))
  admin(@Body() dto: CreateUserDto) {
    return this.usersService.createUser(dto, UserRoles.ADMIN, this.currentUser);
  }
}
