import process from 'node:process';

if (process.argv[2] !== 'up') {
  process.exitCode = 1;
}
