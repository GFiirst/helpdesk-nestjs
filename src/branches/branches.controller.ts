import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { AppAbility, CheckPolicies } from 'src/casl/decorators/check-policies.decorator';
import { Action } from 'src/casl/enums/casl-action';
import { Public } from 'src/auth/decorators/is-public.decorator';
import { AuthRequest } from 'src/auth/interfaces/auth-request.interface';
import { BranchesService } from './branches.services';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';

@ApiTags('Branches')
@ApiCookieAuth()
@Controller('branches')
export class BranchesController {
  constructor(private readonly branchesService: BranchesService) {}

  @Post('create')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Manage, 'manage'))
  createBranch(@Body() dto: CreateBranchDto, @Req() request: AuthRequest) {
    return this.branchesService.createBranch(dto, request.user!);
  }

  @Patch(':branchId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Manage, 'manage'))
  updateBranch(@Param('branchId', ParseUUIDPipe) id: string, @Body() dto: UpdateBranchDto, @Req() request: AuthRequest) {
    return this.branchesService.updateBranch(id, dto, request.user!);
  }

  @Get()
  @Public()
  listBranches() {
    return this.branchesService.listBranches();
  }

  @Get('all')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Manage, 'manage'))
  listAllBranches(@Req() request: AuthRequest) {
    return this.branchesService.listAllBranches(request.user!);
  }
}
