import { resolve } from 'node:path';

// Both builds emit this file as CommonJS, giving the ESM loader the same package root.
export const packageRoot = resolve(__dirname, '../../..');
