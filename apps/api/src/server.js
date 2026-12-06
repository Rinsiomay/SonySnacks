import { createPrisma } from './db.js';
import { createApp } from './app.js';

const prisma = createPrisma();
const app = createApp({ prisma });
const port = process.env.PORT || 3000;

const server = app.listen(port, () => {
    console.log(`Sony Snacks API: http://localhost:${port}/api/v1`);
});

function shutdown(signal) {
  console.log(`${signal} diterima, menutup server...`);
  server.close(() => {
    prisma.$disconnect().finally(() => process.exit(0));
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));