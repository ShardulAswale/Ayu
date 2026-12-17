import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureHttpApplication } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureHttpApplication(app);
  await app.listen(Number(process.env.PORT || 3000), '0.0.0.0');
}
void bootstrap();
