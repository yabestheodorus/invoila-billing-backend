import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser, RateLimit, ZodValidationPipe } from '../common';
import { CustomerService } from './customer.service';
import { createCustomerSchema, type CreateCustomerDto } from './customer.schema';

/** Customer endpoints (protected by the global SupabaseAuthGuard). */
@RateLimit()
@Controller('/customers')
export class CustomerController {
  constructor(private readonly customerService: CustomerService) {}

  @Post()
  create(
    @CurrentUser('id') userId: string,
    @Body(new ZodValidationPipe(createCustomerSchema)) dto: CreateCustomerDto,
  ) {
    return this.customerService.create(userId, dto);
  }

  @Get()
  findAll(@CurrentUser('id') userId: string) {
    return this.customerService.findAll(userId);
  }

  @Get('/:id')
  findOne(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.customerService.findOne(userId, id);
  }
}
