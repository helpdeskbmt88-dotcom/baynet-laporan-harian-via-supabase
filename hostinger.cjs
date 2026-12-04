// LiteSpeed loads this entry with require(). Load the async ESM server with import().
import('./server/index.js').catch(error => {
  console.error('BAYNET failed to start:', error);
  process.exitCode = 1;
});
