import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { BooksService } from './books.service.js';
import {
  BatchUpdateBookStatusDto,
  CreateBookDto,
  CreateCategoryDto,
  QueryBooksDto,
  UpdateBookDto,
} from './dto/books.dto.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { Roles, RolesGuard } from '../common/guards/roles.guard.js';

@Controller('books')
export class BooksController {
  constructor(private readonly booksService: BooksService) {}

  @Get('categories')
  getCategories() {
    return this.booksService.getCategoriesTree();
  }

  @Get('recommended')
  getRecommended() {
    return this.booksService.getRecommended(4);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('staff')
  @Get('meta/options')
  getMetadata() {
    return this.booksService.getMetadata();
  }

  @Get()
  findAll(@Query() query: QueryBooksDto) {
    return this.booksService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.booksService.findOne(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('staff')
  @Post('categories')
  createCategory(@Body() dto: CreateCategoryDto) {
    return this.booksService.createCategory(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('staff')
  @Post()
  create(@Body() dto: CreateBookDto) {
    return this.booksService.create(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('staff')
  @Patch('batch-status')
  batchUpdateStatus(@Body() dto: BatchUpdateBookStatusDto) {
    return this.booksService.batchUpdateStatus(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('staff')
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateBookDto) {
    return this.booksService.update(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('staff')
  @Delete(':id')
  softDelete(@Param('id', ParseIntPipe) id: number) {
    return this.booksService.softDelete(id);
  }
}
