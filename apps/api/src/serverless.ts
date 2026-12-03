import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import express, { type Express, type Request, type Response } from 'express';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';

let cachedApp: Express | null = null;

async function getApp(): Promise<Express> {
  if (cachedApp) return cachedApp;
  const expressApp = express();
  const app = await NestFactory.create(AppModule, new ExpressAdapter(expressApp), {
    logger: ['error', 'warn'],
  });
  configureApp(app, process.env.API_PREFIX ?? 'api/v1');
  await app.init();
  cachedApp = expressApp;
  return cachedApp;
}

/** Vercel Node.js serverless entry point (stateless, connection pool created per cold start). */
export default async function handler(req: Request, res: Response): Promise<void> {
  const app = await getApp();
  app(req, res);
}
