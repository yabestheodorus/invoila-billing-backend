import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module';
import { EmailController } from './email.controller';
import { EmailWebhookService } from './email-webhook.service';

@Module({
  // PrismaService + ResendService come from the global CommonModule;
  // ActivityModule provides ActivityService for the "opened" event.
  imports: [ActivityModule],
  controllers: [EmailController],
  providers: [EmailWebhookService],
})
export class EmailModule {}
