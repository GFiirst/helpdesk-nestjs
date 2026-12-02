import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import { User } from 'src/users/entity/user.entity';
import { SlaPolicy } from 'src/sla/entities/sla-policy.entity';
import { CatalogsService } from './catalogs.service';
import { CreateSlaPolicyDto, UpdateSlaPolicyDto, SlaPolicyQueryDto } from './dto/catalog.dto';

@ApiTags('sla-policies')
@ApiCookieAuth()
@Controller('sla-policies')
export class SlaPoliciesController {
  constructor(private readonly catalogs: CatalogsService) {}

  @Get()
  list(@Query() query: SlaPolicyQueryDto, @CurrentUser() user: User) {
    return this.catalogs.listPolicies(query, user);
  }

  @Get(':policyId')
  get(@Param('policyId', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.catalogs.get(SlaPolicy, 'sla_policy', id, user);
  }

  @Post()
  create(@Body() dto: CreateSlaPolicyDto, @CurrentUser() user: User) {
    return this.catalogs.createPolicy(dto, user);
  }

  @Patch(':policyId')
  update(@Param('policyId', ParseUUIDPipe) id: string, @Body() dto: UpdateSlaPolicyDto, @CurrentUser() user: User) {
    return this.catalogs.updatePolicy(id, dto, user);
  }
}
