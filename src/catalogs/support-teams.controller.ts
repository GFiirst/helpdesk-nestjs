import { AppAbility, CheckPolicies } from 'src/casl/decorators/check-policies.decorator';
import { Action } from 'src/casl/enums/casl-action';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import { CatalogQueryDto, PageQueryDto } from 'src/common/dto/page-query.dto';
import { User } from 'src/users/entity/user.entity';
import { SupportTeam } from 'src/support-teams/entities/support-team.entity';
import { CatalogsService } from './catalogs.service';
import { CreateSupportTeamDto, UpdateSupportTeamDto } from './dto/catalog.dto';

@ApiTags('support-teams')
@ApiCookieAuth()
@Controller('support-teams')
export class SupportTeamsController {
  constructor(private readonly catalogs: CatalogsService) {}

  @Get()
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'support_team'))
  list(@Query() query: CatalogQueryDto, @CurrentUser() user: User) {
    return this.catalogs.list(SupportTeam, 'support_team', query, user);
  }

  @Get(':teamId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'support_team'))
  get(@Param('teamId', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.catalogs.get(SupportTeam, 'support_team', id, user);
  }

  @Post()
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Create, 'support_team'))
  create(@Body() dto: CreateSupportTeamDto, @CurrentUser() user: User) {
    return this.catalogs.createTeam(dto, user);
  }

  @Patch(':teamId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'support_team'))
  update(@Param('teamId', ParseUUIDPipe) id: string, @Body() dto: UpdateSupportTeamDto, @CurrentUser() user: User) {
    return this.catalogs.updateTeam(id, dto, user);
  }

  @Get(':teamId/members')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'support_team'))
  members(@Param('teamId', ParseUUIDPipe) teamId: string, @Query() query: PageQueryDto, @CurrentUser() user: User) {
    return this.catalogs.members(teamId, query, user);
  }

  @Put(':teamId/members/:userId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'support_team'))
  addMember(@Param('teamId', ParseUUIDPipe) teamId: string, @Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() user: User) {
    return this.catalogs.addMember(teamId, userId, user);
  }

  @Delete(':teamId/members/:userId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Delete, 'support_team'))
  @HttpCode(204)
  removeMember(@Param('teamId', ParseUUIDPipe) teamId: string, @Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() user: User) {
    return this.catalogs.removeMember(teamId, userId, user);
  }
}
