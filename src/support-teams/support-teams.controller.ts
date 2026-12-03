import { UserOptionsPageDto } from 'src/users/dto/user-response.dto';
import { UserOptionsQueryDto } from 'src/users/dto/user-options-query.dto';
import { AppAbility, CheckPolicies } from 'src/casl/decorators/check-policies.decorator';
import { Action } from 'src/casl/enums/casl-action';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CatalogQueryDto, PageQueryDto } from 'src/common/dto/page-query.dto';
import { SupportTeamsService } from './support-teams.service';
import { CreateSupportTeamDto } from './dto/create-support-team.dto';
import { UpdateSupportTeamDto } from './dto/update-support-team.dto';

@ApiTags('support-teams')
@ApiCookieAuth()
@Controller('support-teams')
export class SupportTeamsController {
  constructor(private readonly supportTeamsService: SupportTeamsService) {}

  @Get()
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'support_team'))
  findAll(@Query() query: CatalogQueryDto) {
    return this.supportTeamsService.findAll(query);
  }

  @Get(':teamId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'support_team'))
  findOne(@Param('teamId', ParseUUIDPipe) id: string) {
    return this.supportTeamsService.findOne(id);
  }

  @Post()
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Create, 'support_team'))
  @ApiBody({ type: CreateSupportTeamDto })
  create(@Body() createSupportTeamDto: CreateSupportTeamDto) {
    return this.supportTeamsService.create(createSupportTeamDto);
  }

  @Patch(':teamId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'support_team'))
  @ApiBody({ type: UpdateSupportTeamDto })
  update(@Param('teamId', ParseUUIDPipe) id: string, @Body() updateSupportTeamDto: UpdateSupportTeamDto) {
    return this.supportTeamsService.update(id, updateSupportTeamDto);
  }

  @Get(':teamId/members')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'support_team'))
  members(@Param('teamId', ParseUUIDPipe) teamId: string, @Query() query: PageQueryDto) {
    return this.supportTeamsService.findMembers(teamId, query);
  }

  @Get(':teamId/available-users')
  @ApiOkResponse({ type: UserOptionsPageDto })
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'support_team'))
  availableUsers(@Param('teamId', ParseUUIDPipe) teamId: string, @Query() query: UserOptionsQueryDto) {
    return this.supportTeamsService.availableUsers(teamId, query);
  }

  @Put(':teamId/members/:userId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'support_team'))
  addMember(@Param('teamId', ParseUUIDPipe) teamId: string, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.supportTeamsService.addMember(teamId, userId);
  }

  @Delete(':teamId/members/:userId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Delete, 'support_team'))
  @HttpCode(204)
  removeMember(@Param('teamId', ParseUUIDPipe) teamId: string, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.supportTeamsService.removeMember(teamId, userId);
  }
}
