// LiteSpeed loads this entry with require(). Load the async ESM server with import().
process.env.BAYNET_DB_DRIVER = 'mysql';
process.env.BAYNET_SECURE_COOKIE ??= '1';

import('./server/index.js').then(({ startServer }) => startServer()).catch(error => {
  console.error('BAYNET failed to start:', error);
  process.exitCode = 1;
});
