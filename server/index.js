import { announce } from './page.js';
import { createSite } from './site.js';

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST ?? '0.0.0.0';
try {
  const { server, auth } = await createSite();
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is in use. Choose another one with PORT=3001 npm start.` : err.message);
    process.exit(1);
  });
  server.listen(port, host, () => {
    console.log(`\n  Your site:  http://localhost:${port}\n  Edit it at: http://localhost:${port}/admin`);
    announce(auth, `http://localhost:${port}`);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(() => process.exit(0)).closeIdleConnections());
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
