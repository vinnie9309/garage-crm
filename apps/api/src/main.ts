import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { CONFIG, type Config } from './config';
import { serveWeb } from './web';

if (existsSync('.env')) process.loadEnvFile();

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app);
  serveWeb(app);
  app.enableShutdownHooks();
  await app.listen(app.get<Config>(CONFIG).PORT);
}
void bootstrap();
