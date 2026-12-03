import { Logger, type INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';

export function configureApp(app: INestApplication, prefix = 'api/v1'): void {
  app.setGlobalPrefix(prefix);
  app.use(cookieParser());
  const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    origin: origins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('StockPilot API')
    .setDescription('Inventory intelligence for every branch. RESTful API v1.')
    .setVersion('1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'access-token')
    .addCookieAuth('sp_access')
    .addTag('Auth')
    .addTag('Users')
    .addTag('Branches')
    .addTag('Products')
    .addTag('Categories')
    .addTag('Inventory')
    .addTag('Stock Movements')
    .addTag('Stock Transfers')
    .addTag('Suppliers')
    .addTag('Purchase Orders')
    .addTag('Analytics')
    .addTag('Import / Export')
    .addTag('Audit Logs')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: { persistAuthorization: true },
  });
  Logger.log(`Swagger tersedia di /api/docs`, 'Bootstrap');
}
