import { AppAbility, CheckPolicies } from 'src/casl/decorators/check-policies.decorator';
import { Action } from 'src/casl/enums/casl-action';
import { Body, Controller, Get, Param, ParseUUIDPipe, Req, Patch, Post, Query } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from 'src/auth/interfaces/auth-request.interface';
import { SlaPoliciesService } from './sla-policies.service';
import { CreateSlaPolicyDto } from './dto/create-sla-policy.dto';
import { UpdateSlaPolicyDto } from './dto/update-sla-policy.dto';
import { SlaPolicyQueryDto } from './dto/sla-policy-query.dto';

@ApiTags('sla-policies')
@ApiCookieAuth()
@Controller('sla-policies')
export class SlaPoliciesController {
  constructor(private readonly slaPoliciesService: SlaPoliciesService) {}

  @Get()
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'sla_policy'))
  findAll(@Query() query: SlaPolicyQueryDto, @Req() request: AuthenticatedRequest) {
    return this.slaPoliciesService.findAll(query, request.user);
  }

  @Get(':policyId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'sla_policy'))
  findOne(@Param('policyId', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.slaPoliciesService.findOne(id, request.user);
  }

  @Post()
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Create, 'sla_policy'))
  @ApiBody({ type: CreateSlaPolicyDto })
  create(@Body() createSlaPolicyDto: CreateSlaPolicyDto) {
    return this.slaPoliciesService.create(createSlaPolicyDto);
  }

  @Patch(':policyId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'sla_policy'))
  @ApiBody({ type: UpdateSlaPolicyDto })
  update(@Param('policyId', ParseUUIDPipe) id: string, @Body() updateSlaPolicyDto: UpdateSlaPolicyDto) {
    return this.slaPoliciesService.update(id, updateSlaPolicyDto);
  }
}
