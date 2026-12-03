import { appendFileSync } from 'node:fs';
import childProcess from 'node:child_process';
import process from 'node:process';
import { syncBuiltinESMExports } from 'node:module';

const originalSpawn = childProcess.spawn;
childProcess.spawn = function (command, args, options) {
  const probePath = process.env.PANTHEON_SPAWN_OPTIONS_PROBE;
  if (probePath) {
    appendFileSync(
      probePath,
      `${JSON.stringify({
        command: String(command),
        args: Array.isArray(args) ? args : [],
        windowsHide: options?.windowsHide ?? false,
      })}\n`,
    );
  }
  return originalSpawn.call(this, command, args, options);
};

syncBuiltinESMExports();
