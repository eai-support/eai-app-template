import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import dotenv from 'dotenv';
import dotenvExpand from 'dotenv-expand';

process.env.NODE_ENV = 'production';
if (process.argv[2] === '--production-env-file') {
  process.argv.splice(2, 1);
  dotenv.config({ path: '.env.production' });
  dotenvExpand.expand({ parsed: process.env });
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  strict: false,
  options: {
    help: { type: 'boolean', short: 'h' },
    hostname: { type: 'string', short: 'H' },
    port: { type: 'string', short: 'p' },
    keepAliveTimeout: { type: 'string' },
  },
});
if (!values.help) {
  // Supply the same compiled configuration used by the standalone server.
  // Loading next.config.ts at startup would require development dependencies.
  const directory = positionals[0] ?? '.';
  const build = JSON.parse(await readFile(resolve(directory, '.next/required-server-files.json'), 'utf8'));
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(build.config);
}

const require = createRequire(import.meta.url);
const nextCli = require.resolve('next/dist/bin/next');
process.argv.splice(1, 1, nextCli, 'start');
await import(pathToFileURL(nextCli).href);
