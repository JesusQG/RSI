import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const identifier = /^[A-Za-z_$][\w$]*$/;
const reserved = new Set(('await break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield arguments eval').split(' '));
const infrastructure = new Set(['constructor', 'connect', 'disconnect', 'send', '_proxies']);

// Árbol resultante: hosts -> classes -> methods -> params.
// Los tipos son metadatos: el B.O. valida las reglas de negocio.
export function parseSDL(sdlContent) {
  if (typeof sdlContent !== 'string') throw new TypeError('SDL debe ser texto');
  const hosts = [];
  const classNames = new Set();
  const facadeMethods = new Set();
  let host = null;
  let service = null;
  let methodsOpen = false;
  const lines = sdlContent.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const [index, raw] of lines.entries()) {
    const line = raw.replace(/\s*\/\/.*$/, '').trim();
    if (!line || line.startsWith('#')) continue;
    const fail = (message) => { throw new SyntaxError(`SDL línea ${index + 1}: ${message}`); };
    const checkName = (name) => {
      if (!identifier.test(name) || reserved.has(name)) fail(`Identificador inválido: ${name}`);
    };
    let match;
    if ((match = /^@host\s*:\s*(\S+)$/i.exec(line))) {
      if (host) fail('Cierra @endHost antes de abrir otro host');
      host = { host: match[1], port: null, classes: [] };
      hosts.push(host);
    } else if ((match = /^@port\s*:\s*(\d+)$/i.exec(line))) {
      if (!host || service || host.port !== null || host.classes.length) fail('@port debe aparecer una vez antes de las clases');
      const port = Number(match[1]);
      if (port < 1 || port > 65535) fail('Puerto fuera del rango 1..65535');
      host.port = port;
    } else if ((match = /^@class\s+(\S+)$/i.exec(line))) {
      if (!host || host.port === null || service) fail('@class requiere host y puerto, sin otra clase abierta');
      checkName(match[1]);
      if (match[1] === 'Cli' || classNames.has(match[1])) fail(`Clase repetida o reservada: ${match[1]}`);
      classNames.add(match[1]);
      service = { name: match[1], methods: [] };
      host.classes.push(service);
      methodsOpen = false;
    } else if (/^@method$/i.test(line)) {
      if (!service) fail('@method fuera de una clase');
      methodsOpen = true;
    } else if (/^@endClass$/i.test(line)) {
      if (!service || !service.methods.length) fail('Clase ausente o sin métodos');
      service = null;
      methodsOpen = false;
    } else if (/^@endHost$/i.test(line)) {
      if (!host || service || !host.classes.length) fail('Host ausente, vacío o con clase sin cerrar');
      host = null;
    } else {
      if (!service || !methodsOpen) fail('Se esperaba una directiva SDL o @method');
      match = /^([A-Za-z_$][\w$]*)\s*\(([^()]*)\)\s*(?::\s*([A-Za-z_$][\w$]*))?\s*;?$/.exec(line);
      if (!match) fail(`Firma de método inválida: ${line}`);
      const [, name, parameters, returnType] = match;
      checkName(name);
      if (infrastructure.has(name) || facadeMethods.has(name)) fail(`Método repetido o reservado en ProxyCli: ${name}`);
      facadeMethods.add(name);
      const paramNames = new Set();
      const params = parameters.trim() ? parameters.split(',').map((part) => {
        const words = part.trim().split(/\s+/);
        if (words.length > 2) fail(`Parámetro inválido: ${part}`);
        const paramName = words.at(-1);
        checkName(paramName);
        if (words.length === 2 && !identifier.test(words[0])) fail(`Tipo inválido: ${words[0]}`);
        if (paramNames.has(paramName)) fail(`Parámetro repetido: ${paramName}`);
        paramNames.add(paramName);
        return { name: paramName, type: words.length === 2 ? words[0] : null };
      }) : [];
      service.methods.push({ name, params, returnType: returnType ?? null });
    }
  }
  if (service || host) throw new SyntaxError('SDL incompleto: falta @endClass o @endHost');
  if (!hosts.length) throw new SyntaxError('SDL vacío: se requiere al menos un host');
  return hosts;
}

const generated = '// Generado por compiler/sdlCompiler.js. Edita el SDL y vuelve a compilar.\n';

export function generateProxyCode(serviceClass, hostConfig) {
  const methods = serviceClass.methods.map(({ name, params }) => {
    const args = params.map((param) => param.name).join(', ');
    // Retornar el objeto directamente evita colisiones con parámetros llamados jsonData.
    return `  async ${name}(${args}) {\n    return this.send({\n      nameObject: ${JSON.stringify(serviceClass.name)},\n      nameMethod: ${JSON.stringify(name)},\n      params: [${args}],\n    });\n  }`;
  }).join('\n\n');
  return `${generated}import { SocketClient } from '../../lib/SocketClient.js';\n\nexport class Proxy${serviceClass.name} extends SocketClient {\n  constructor(host = ${JSON.stringify(hostConfig.host)}, port = ${hostConfig.port}) {\n    super(host, port);\n  }\n\n${methods}\n}\n`;
}

function generateFacade(entries) {
  const imports = entries.map(({ service }) => `import { Proxy${service.name} } from './Proxy${service.name}.js';`).join('\n');
  const instances = entries.map(({ service, host }, index) => `    this._proxies[${index}] = new Proxy${service.name}(host ?? ${JSON.stringify(host.host)}, port ?? ${host.port});`).join('\n');
  const aliases = entries.map(({ service }, index) => {
    const alias = service.name[0].toLowerCase() + service.name.slice(1);
    return `  get ${alias}() { return this._proxies[${index}]; }`;
  }).join('\n');
  const methods = entries.flatMap(({ service }, index) => service.methods.map(({ name, params }) => {
    const args = params.map((param) => param.name).join(', ');
    return `  async ${name}(${args}) {\n    return this._proxies[${index}].${name}(${args});\n  }`;
  })).join('\n\n');
  const names = new Set(infrastructure);
  for (const { service } of entries) for (const method of service.methods) names.add(method.name);
  for (const { service } of entries) {
    const alias = service.name[0].toLowerCase() + service.name.slice(1);
    if (names.has(alias)) throw new SyntaxError(`Alias de clase en conflicto: ${alias}`);
    names.add(alias);
  }
  return `${generated}${imports}\n\nexport class ProxyCli {\n  constructor(host, port) {\n    this._proxies = [];\n${instances}\n  }\n\n${aliases}\n\n  async connect() {\n    try {\n      for (const proxy of this._proxies) await proxy.connect();\n    } catch (error) {\n      await Promise.allSettled(this._proxies.map((proxy) => proxy.disconnect()));\n      throw error;\n    }\n  }\n\n  async disconnect() {\n    const results = await Promise.allSettled(this._proxies.map((proxy) => proxy.disconnect()));\n    const errors = results.filter((result) => result.status === 'rejected').map((result) => result.reason);\n    if (errors.length) throw new AggregateError(errors, 'No se pudieron cerrar todos los proxies');\n  }\n\n${methods}\n}\n`;
}

export async function compileSDL(sdlPath = path.join(root, 'sdl/services.sdl'), outputDir = path.join(root, 'client/proxies')) {
  const hosts = parseSDL(await fs.readFile(sdlPath, 'utf8'));
  const entries = hosts.flatMap((host) => host.classes.map((service) => ({ host, service })));
  // Validar y generar todo antes de tocar los archivos existentes.
  const files = entries.map(({ host, service }) => ({ name: `Proxy${service.name}.js`, code: generateProxyCode(service, host) }));
  files.push({ name: 'ProxyCli.js', code: generateFacade(entries) });
  await fs.mkdir(outputDir, { recursive: true });
  for (const file of files) await fs.writeFile(path.join(outputDir, file.name), file.code, 'utf8');
  return files.map((file) => path.join(outputDir, file.name));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  compileSDL().then((files) => console.log(`SDL compilado: ${files.length} archivos generados`)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
