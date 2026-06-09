import { Module } from '@nestjs/common';
import { CommonModule } from '../common';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [CommonModule], // PrismaService (CommonModule is global)
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
