import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function exportSwagger(): Promise<void> {
  const app = await NestFactory.create(AppModule, { logger: false });
  const config = new DocumentBuilder()
    .setTitle('StockPilot API')
    .setDescription('Inventory intelligence for every branch. RESTful API v1.')
    .setVersion('1.0')
    .addBearerAuth()
    .addCookieAuth('sp_access')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  writeFileSync('swagger.json', JSON.stringify(document, null, 2));
  await app.close();
  // eslint-disable-next-line no-console
  console.log('Swagger specification written to apps/api/swagger.json');
}

void exportSwagger();
