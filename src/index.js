import { createServer } from './server.js';

const server = createServer();
const port = await server.listen(Number(process.env.PORT) || 3000);
console.log(`Card Sleuth listening on port ${port}`);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await server.close();
    process.exit(0);
  });
}
