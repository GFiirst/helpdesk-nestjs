import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import { CatalogQueryDto } from 'src/common/dto/page-query.dto';
import { User } from 'src/users/entity/user.entity';
import { TicketCategory } from 'src/tickets/entities/ticket-category.entity';
import { CatalogsService } from './catalogs.service';
import { CreateTicketCategoryDto, UpdateTicketCategoryDto } from './dto/catalog.dto';

@ApiTags('ticket-categories')
@ApiCookieAuth()
@Controller('ticket-categories')
export class TicketCategoriesController {
  constructor(private readonly catalogs: CatalogsService) {}

  @Get()
  list(@Query() query: CatalogQueryDto, @CurrentUser() user: User) {
    return this.catalogs.list(TicketCategory, 'ticket_category', query, user);
  }

  @Get(':categoryId')
  get(@Param('categoryId', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.catalogs.get(TicketCategory, 'ticket_category', id, user);
  }

  @Post()
  create(@Body() dto: CreateTicketCategoryDto, @CurrentUser() user: User) {
    return this.catalogs.createCategory(dto, user);
  }

  @Patch(':categoryId')
  update(@Param('categoryId', ParseUUIDPipe) id: string, @Body() dto: UpdateTicketCategoryDto, @CurrentUser() user: User) {
    return this.catalogs.updateCategory(id, dto, user);
  }
}
