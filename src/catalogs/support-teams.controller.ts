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
  list(@Query() query: CatalogQueryDto, @CurrentUser() user: User) {
    return this.catalogs.list(SupportTeam, 'support_team', query, user);
  }

  @Get(':teamId')
  get(@Param('teamId', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.catalogs.get(SupportTeam, 'support_team', id, user);
  }

  @Post()
  create(@Body() dto: CreateSupportTeamDto, @CurrentUser() user: User) {
    return this.catalogs.createTeam(dto, user);
  }

  @Patch(':teamId')
  update(@Param('teamId', ParseUUIDPipe) id: string, @Body() dto: UpdateSupportTeamDto, @CurrentUser() user: User) {
    return this.catalogs.updateTeam(id, dto, user);
  }

  @Get(':teamId/members')
  members(@Param('teamId', ParseUUIDPipe) teamId: string, @Query() query: PageQueryDto, @CurrentUser() user: User) {
    return this.catalogs.members(teamId, query, user);
  }

  @Put(':teamId/members/:userId')
  addMember(@Param('teamId', ParseUUIDPipe) teamId: string, @Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() user: User) {
    return this.catalogs.addMember(teamId, userId, user);
  }

  @Delete(':teamId/members/:userId')
  @HttpCode(204)
  removeMember(@Param('teamId', ParseUUIDPipe) teamId: string, @Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() user: User) {
    return this.catalogs.removeMember(teamId, userId, user);
  }
}
