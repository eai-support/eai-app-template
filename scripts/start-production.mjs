import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import dotenvExpand from 'dotenv-expand';

process.env.NODE_ENV = 'production';
if (process.argv[2] === '--production-env-file') {
  process.argv.splice(2, 1);
  dotenv.config({ path: '.env.production' });
  dotenvExpand.expand({ parsed: process.env });
}

const require = createRequire(import.meta.url);
const nextCli = require.resolve('next/dist/bin/next');
process.argv.splice(1, 1, nextCli, 'start');
await import(pathToFileURL(nextCli).href);
