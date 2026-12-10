import { createApp } from './app.js';
import { configuration } from './config/env.js';
import { connect } from './models/index.js';
import { createStorage } from './storage/index.js';

try {
  const config = configuration();
  await connect(config.MONGODB_URI);
  const storage = createStorage(config);
  const clean = () => storage.drain().catch(() => console.error('Storage cleanup will retry.'));
  clean();
  setInterval(clean, 60_000).unref();
  createApp(config, storage).listen(config.PORT, error => {
    if (error) {
      console.error(error.code === 'EADDRINUSE'
        ? 'Port ' + config.PORT + ' is already in use. Set PORT and update PAGETURN_API_TARGET.'
        : 'The API could not listen on port ' + config.PORT + '.');
      process.exit(1);
    }
    console.log('PageTurn API on port ' + config.PORT);
  });
} catch (error) {
  console.error(error.message.startsWith('Invalid or missing') || error.message.startsWith('CLIENT_ORIGIN') || error.message.startsWith('MongoDB must') || error.message.startsWith('Build client/dist')
    ? error.message : 'PageTurn could not start. Check database connectivity and configuration.');
  process.exit(1);
}
