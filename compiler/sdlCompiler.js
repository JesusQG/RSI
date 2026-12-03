import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Parsea el archivo SDL y extrae hosts, puertos, clases y métodos
export function parseSDL(sdlContent) {
  throw new Error('TODO: implementar parseSDL(sdlContent)');
}

// Genera el código de un proxy cliente a partir de una clase definida en el SDL
export function generateProxyCode(serviceClass, hostConfig) {
  throw new Error('TODO: implementar generateProxyCode(serviceClass, hostConfig)');
}

// Lee el archivo SDL y escribe los stubs generados en client/proxies/
export async function compileSDL(sdlPath = path.resolve('sdl/services.sdl')) {
  const content = await fs.readFile(sdlPath, 'utf8');
  parseSDL(content);
  throw new Error('TODO: completar generación de proxies en compileSDL()');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  compileSDL().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
