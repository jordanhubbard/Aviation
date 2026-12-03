'use strict';
// Test-only stop at readiness; a sentinel prevents dependency default re-signalling.
// Detect handlers installed after readiness. A second event only cleans up a failing preimage.
const write = process.stdout.write;
process.on('SIGTERM', () => {});
let published = false;
process.stdout.write = function (chunk, ...args) {
  const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
  if (!published && text.startsWith('{"schema":"aviation/explanation-broker-ready@1"')) {
    published = true;
    const atReady = new Set(process.listeners('SIGTERM'));
    process.emit('SIGTERM');
    queueMicrotask(() => {
      const late = process.listeners('SIGTERM').filter(listener => !atReady.has(listener));
      write.call(this, 'ready-stop-hook=' + JSON.stringify({ handled: late.length === 0 }) + '\n');
      if (late.length) process.emit('SIGTERM');
    });
  }
  return write.call(this, chunk, ...args);
};
