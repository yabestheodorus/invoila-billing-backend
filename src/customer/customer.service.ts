import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../common';
import { Prisma } from '../generated/prisma/client';
import type { CreateCustomerDto } from './customer.schema';

/** Customer master data. Names are unique per user. */
@Injectable()
export class CustomerService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(userId: string) {
    return this.prisma.customer.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(userId: string, id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, userId },
    });
    if (!customer) {
      throw new NotFoundException(`Customer ${id} not found`);
    }
    return customer;
  }

  async create(userId: string, dto: CreateCustomerDto) {
    try {
      return await this.prisma.customer.create({ data: { userId, ...dto } });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          `A customer named "${dto.name}" already exists`,
        );
      }
      throw error;
    }
  }

  /**
   * Resolve the customer for an invoice: use `customerId` when provided,
   * otherwise reuse an existing customer with the same name, or create one from
   * the billed party. Returns the customer id to store on the invoice.
   */
  async resolveForInvoice(
    userId: string,
    customerId: string | undefined,
    party: CreateCustomerDto,
  ): Promise<string> {
    if (customerId) {
      const existing = await this.prisma.customer.findFirst({
        where: { id: customerId, userId },
      });
      if (!existing) {
        throw new NotFoundException(`Customer ${customerId} not found`);
      }
      return existing.id;
    }

    const byName = await this.prisma.customer.findUnique({
      where: { userId_name: { userId, name: party.name } },
    });
    if (byName) return byName.id;

    const created = await this.prisma.customer.create({
      data: { userId, ...party },
    });
    return created.id;
  }
}
