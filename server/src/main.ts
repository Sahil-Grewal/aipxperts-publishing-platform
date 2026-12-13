import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { loadAppConfig } from './config/app-config.js';

// Load server/.env when present (Node built-in; no dotenv dependency).
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

async function bootstrap() {
  const config = loadAppConfig();
  const app = await NestFactory.create(AppModule);
  configureApp(app, config);
  await app.listen(config.port);
}
await bootstrap();
