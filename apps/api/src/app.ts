import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { dbReady } from './db/connect';
import { AppError, notFound } from './lib/errors';
import { logger } from './lib/logger';
import { captureError } from './lib/monitoring';
import { redis } from './lib/redis';
import { globalLimit } from './middleware/rate-limit';
import { adminRoutes } from './modules/routes.admin';
import { authRoutes, notificationRoutes, userRoutes } from './modules/routes.auth';
import { aiRoutes, complaintRoutes, fileRoutes, mapRoutes, publicRoutes, uploadRoutes } from './modules/routes.complaints';
import { openApiDocument } from './openapi/document';

const errorHandler: ErrorRequestHandler = (err: unknown, req, res, _next) => {
  let e: AppError;
  if (err instanceof AppError) e = err;
  else if (err instanceof multer.MulterError) {
    e = err.code === 'LIMIT_FILE_SIZE'
      ? new AppError(413, 'FILE_TOO_LARGE', `Images can be up to ${env.MAX_UPLOAD_MB} MB`)
      : new AppError(400, 'INVALID_UPLOAD', 'The upload was not valid');
  } else if (err instanceof mongoose.Error.CastError || err instanceof mongoose.Error.ValidationError) {
    e = new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid');
  } else if (typeof (err as { status?: unknown }).status === 'number' && (err as { status: number }).status < 500) {
    const s = (err as { status: number }).status;
    e = new AppError(s, s === 413 ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST', 'The request could not be read');
  } else {
    logger.error({ err, requestId: req.id }, 'unhandled error');
    captureError(err, String(req.id));
    e = new AppError(500, 'INTERNAL_ERROR', 'Something went wrong on our side');
  }
  res.status(e.status).json({ success: false, error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) }, requestId: req.id });
};

export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(pinoHttp({
    logger,
    genReqId: (_req, res) => {
      const id = randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
    autoLogging: { ignore: (r) => r.url === '/health' || r.url === '/ready' },
    // Query strings can hold coordinates and signed-URL secrets, so only the path is logged.
    serializers: { req: (r: { id: string; method: string; url: string }) => ({ id: r.id, method: r.method, url: r.url.split('?')[0] }), res: (r: { statusCode: number }) => ({ statusCode: r.statusCode }) },
  }));
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cors({ origin: env.corsOrigins, credentials: true, maxAge: 600 }));

  app.get('/health', (_req, res) => void res.json({ status: 'ok' }));
  app.get('/ready', async (_req, res) => {
    const r = redis();
    const redisOk = !r || (await r.ping().then(() => true, () => false));
    const ok = dbReady() && redisOk;
    res.status(ok ? 200 : 503).json({ status: ok ? 'ready' : 'not_ready', mongodb: dbReady(), redis: r ? redisOk : 'not_configured' });
  });
  app.get('/openapi.json', (_req, res) => void res.json(openApiDocument()));
  app.use('/docs', (_req: express.Request, res: express.Response, next: express.NextFunction) => { res.removeHeader('Content-Security-Policy'); next(); }, swaggerUi.serve, swaggerUi.setup(openApiDocument()));

  app.use('/api/v1/files', fileRoutes);
  app.use(globalLimit);
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/complaints', complaintRoutes);
  app.use('/api/v1/uploads', uploadRoutes);
  app.use('/api/v1/ai', aiRoutes);
  app.use('/api/v1/map', mapRoutes);
  app.use('/api/v1/admin', adminRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/public', publicRoutes);
  app.use((_req, _res, next) => next(notFound('Route')));
  app.use(errorHandler);
  return app;
}
