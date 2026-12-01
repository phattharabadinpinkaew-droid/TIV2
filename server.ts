import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { registerApiRoutes } from './server/routes.ts';
import { syncOverdueAndDueSoon } from './server/db.ts';

async function startServer() {
  const app = express();
  const PORT = 3000;

  registerApiRoutes(app);

  // Periodic background overdue check every 5 minutes
  setInterval(() => {
    syncOverdueAndDueSoon();
  }, 5 * 60 * 1000);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WIC IT Borrowing System running at http://localhost:${PORT}`);
  });
}

startServer();
