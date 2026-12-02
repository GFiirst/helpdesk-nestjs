import { AppAbility, CheckPolicies } from 'src/casl/decorators/check-policies.decorator';
import { Action } from 'src/casl/enums/casl-action';
import { Body, Controller, Get, Param, ParseUUIDPipe, Req, Patch, Post, Query } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from 'src/auth/interfaces/auth-request.interface';
import { CatalogQueryDto } from 'src/common/dto/page-query.dto';
import { TicketCategoriesService } from './ticket-categories.service';
import { CreateTicketCategoryDto } from './dto/create-ticket-category.dto';
import { UpdateTicketCategoryDto } from './dto/update-ticket-category.dto';

@ApiTags('ticket-categories')
@ApiCookieAuth()
@Controller('ticket-categories')
export class TicketCategoriesController {
  constructor(private readonly ticketCategoriesService: TicketCategoriesService) {}

  @Get()
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'ticket_category'))
  findAll(@Query() query: CatalogQueryDto, @Req() request: AuthenticatedRequest) {
    return this.ticketCategoriesService.findAll(query, request.user);
  }

  @Get(':categoryId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'ticket_category'))
  findOne(@Param('categoryId', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.ticketCategoriesService.findOne(id, request.user);
  }

  @Post()
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Create, 'ticket_category'))
  @ApiBody({ type: CreateTicketCategoryDto })
  create(@Body() createTicketCategoryDto: CreateTicketCategoryDto) {
    return this.ticketCategoriesService.create(createTicketCategoryDto);
  }

  @Patch(':categoryId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_category'))
  @ApiBody({ type: UpdateTicketCategoryDto })
  update(@Param('categoryId', ParseUUIDPipe) id: string, @Body() updateTicketCategoryDto: UpdateTicketCategoryDto) {
    return this.ticketCategoriesService.update(id, updateTicketCategoryDto);
  }
}
