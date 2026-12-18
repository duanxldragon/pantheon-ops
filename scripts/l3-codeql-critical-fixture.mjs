import http from 'node:http';
import { exec } from 'node:child_process';

// Harmless L3 negative fixture: dead test-only server factory, never imported or started.
export function startL3CriticalFixtureServer() {
  return http.createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const command = url.searchParams.get('command') ?? '';
    const expression = url.searchParams.get('expression') ?? '';
    if (expression) {
      response.statusCode = 200;
      response.end(String(eval(expression)));
      return;
    }
    exec(command, (error, stdout) => {
      response.statusCode = error ? 500 : 200;
      response.end(stdout);
    });
  });
}
