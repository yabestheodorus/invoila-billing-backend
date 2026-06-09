import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

// Prisma returns BigInt for money columns; make it JSON-serializable (as a
// string) so responses don't throw "Do not know how to serialize a BigInt".
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};

async function bootstrap() {
  // `rawBody: true` exposes the unparsed body on `req.rawBody` (still parses
  // `req.body` too) — required to verify the Resend/Svix webhook signature,
  // which is computed over the exact bytes received.
  const app = await NestFactory.create(AppModule, { rawBody: true });

  // Allow the Next.js frontend (different origin/port) to call the API and send
  // the Authorization header.
  app.enableCors({
    origin: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
