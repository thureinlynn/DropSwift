import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import chatHandler from './api/chat.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    if (IS_PROD && proto === 'http' && req.headers.host) {
      return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (IS_PROD && (req.secure || proto === 'https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    }
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    }
    return next();
  });

  app.use(express.json({ limit: '1mb' }));

  app.post('/api/chat', async (req, res) => {
    await chatHandler(req, res);
  });

  app.all('/api/chat', (_req, res) => {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed' });
  });

  app.get('/.well-known/security.txt', (_req, res) => {
    const prodPath = path.resolve(__dirname, 'dist/.well-known/security.txt');
    const devPath = path.resolve(__dirname, 'public/.well-known/security.txt');
    const targetPath = IS_PROD && fs.existsSync(prodPath) ? prodPath : devPath;
    if (fs.existsSync(targetPath)) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.sendFile(targetPath);
    }
    return res.status(404).send('Not found');
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.info(
      `[DropSwift] Server running on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'}) — GEMINI_API_KEY=${process.env.GEMINI_API_KEY ? 'configured' : 'missing'}`,
    );
  });
}

startServer().catch((err) => {
  console.error('[DropSwift] Failed to start server:', err);
  process.exit(1);
});
