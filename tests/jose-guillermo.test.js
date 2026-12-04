import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseSDL, compileSDL, generateProxyCode } from '../compiler/sdlCompiler.js';
import { Message } from '../server/businessObjects/Message.js';

const sdl = await fs.readFile(new URL('../sdl/services.sdl', import.meta.url), 'utf8');

test('SDL oficial: endpoint, clases, parámetros, tipos opcionales y mayúsculas', () => {
  const [host] = parseSDL(sdl);
  assert.equal(host.host, 'localhost');
  assert.equal(host.port, 2000);
  assert.deepEqual(host.classes.map((service) => service.name), ['Operaciones', 'Message']);
  assert.deepEqual(host.classes[0].methods[0], {
    name: 'Sumar', params: [{ name: 'x', type: 'int' }, { name: 'y', type: 'int' }], returnType: 'integer',
  });
  assert.deepEqual(host.classes[1].methods[0], {
    name: 'showMessage', params: [{ name: 'm', type: null }], returnType: null,
  });
});

test('soporta CRLF, comentarios, parámetros sin tipo y métodos sin argumentos', () => {
  const parsed = parseSDL('\uFEFF' + sdl.replaceAll('\n', '\r\n').replace('showMessage(m)', 'showMessage(m); // texto\r\n ping() : string'));
  assert.deepEqual(parsed[0].classes[1].methods[1], { name: 'ping', params: [], returnType: 'string' });
});

test('SDL inválido se rechaza con diagnóstico', () => {
  const invalid = [
    '', sdl.replace('@port:2000', '@port:0'), sdl.replace('@port:2000', ''),
    sdl.replace('@endHost', ''), sdl.replace('@endClass', ''),
    sdl.replace('showMessage(m)', 'showMessage(m,)'),
    sdl.replace('showMessage(m)', 'showMessage(m, m)'),
    sdl.replace('showMessage(m)', 'connect(m)'),
    sdl.replace('showMessage(m)', 'Sumar(m)'),
    sdl.replace('@class Message', '@class Operaciones'),
    sdl.replace('showMessage(m)', 'showMessage(class)'),
    sdl.replace('showMessage(m)', 'showMessage(m) basura'),
  ];
  for (const source of invalid) assert.throws(() => parseSDL(source), SyntaxError);
  assert.throws(() => parseSDL(null), TypeError);
});

test('generación escapa host y no colisiona con parámetro jsonData', () => {
  const [host] = parseSDL(sdl.replace('showMessage(m)', 'showMessage(jsonData)'));
  const code = generateProxyCode(host.classes[1], { host: 'un"host', port: 2000 });
  assert.ok(code.includes('un\\"host'));
  assert.ok(code.includes('params: [jsonData]'));
  assert.ok(!code.includes('const jsonData'));
});

async function fixture(callback, source = sdl) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'rsi-compiler-'));
  try {
    const output = path.join(temp, 'client/proxies');
    const input = path.join(temp, 'services.sdl');
    await fs.writeFile(path.join(temp, 'package.json'), '{"type":"module"}');
    await fs.mkdir(path.join(temp, 'lib'));
    await fs.copyFile(new URL('../lib/SocketClient.js', import.meta.url), path.join(temp, 'lib/SocketClient.js'));
    await fs.writeFile(input, source);
    const files = await compileSDL(input, output);
    await callback({ input, output, files });
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

test('compilación determinista y SDL inválido no sobreescribe proxies', async () => {
  await fixture(async ({ input, output, files }) => {
    assert.deepEqual(files.map((file) => path.basename(file)), ['ProxyOperaciones.js', 'ProxyMessage.js', 'ProxyCli.js']);
    const before = await Promise.all(files.map((file) => fs.readFile(file, 'utf8')));
    await compileSDL(input, output);
    assert.deepEqual(await Promise.all(files.map((file) => fs.readFile(file, 'utf8'))), before);
    await fs.writeFile(input, sdl.replace('@endHost', ''));
    await assert.rejects(compileSDL(input, output), SyntaxError);
    assert.deepEqual(await Promise.all(files.map((file) => fs.readFile(file, 'utf8'))), before);
  });
});

test('proxies generados: herencia, payload, fachada, resultado y rechazo remoto simulado', async () => {
  await fixture(async ({ output }) => {
    const { ProxyCli } = await import(pathToFileURL(path.join(output, 'ProxyCli.js')));
    const cli = new ProxyCli('127.0.0.1', 3456);
    assert.equal(cli.message.host, '127.0.0.1');
    assert.equal(cli.operaciones.port, 3456);
    assert.equal(typeof cli.message.send, 'function');
    const requests = [];
    const message = new Message();
    // Doble de transporte: no prueba TCP ni reemplaza la implementación de Jesús.
    cli.message.send = async (request) => {
      requests.push(request);
      return message.ShowMessage(...request.params);
    };
    cli.operaciones.send = async (request) => { requests.push(request); return 7; };
    assert.equal(await cli.showMessage(' Hola '), 'Mensaje recibido: Hola');
    assert.equal(await cli.Sumar(3, 4), 7);
    assert.deepEqual(requests, [
      { nameObject: 'Message', nameMethod: 'showMessage', params: [' Hola '] },
      { nameObject: 'Operaciones', nameMethod: 'Sumar', params: [3, 4] },
    ]);
    await assert.rejects(cli.showMessage(' '), /texto no vacío/);
    assert.equal(await cli.showMessage('Después del error'), 'Mensaje recibido: Después del error');
  });
});

test('fachada conserva endpoints por servicio y admite sobrescribirlos', async () => {
  const multi = sdl.replace('    @class Message', '@endHost\n@host:127.0.0.1\n@port:2001\n    @class Message');
  await fixture(async ({ output }) => {
    const { ProxyCli } = await import(pathToFileURL(path.join(output, 'ProxyCli.js')));
    const cli = new ProxyCli();
    assert.equal(cli.operaciones.port, 2000);
    assert.equal(cli.message.port, 2001);
    assert.equal(cli.message.host, '127.0.0.1');
    assert.equal(new ProxyCli('otro', 3000).message.port, 3000);
  }, multi);
});

test('fachada limpia conexiones parciales e intenta cerrar todos los proxies', async () => {
  await fixture(async ({ output }) => {
    const { ProxyCli } = await import(pathToFileURL(path.join(output, 'ProxyCli.js')));
    const cli = new ProxyCli();
    let closed = 0;
    cli.operaciones.connect = async () => {};
    cli.message.connect = async () => { throw new Error('Sin conexión'); };
    cli.operaciones.disconnect = async () => { closed++; throw new Error('Fallo de cierre'); };
    cli.message.disconnect = async () => { closed++; };
    await assert.rejects(cli.connect(), /Sin conexión/);
    assert.equal(closed, 2);
    await assert.rejects(cli.disconnect(), AggregateError);
    assert.equal(closed, 4);
  });
});

test('Message valida texto sin coerciones y conserva Unicode', () => {
  const message = new Message();
  assert.equal(message.ShowMessage('  ¡Hola, José! 📩  '), 'Mensaje recibido: ¡Hola, José! 📩');
  for (const value of ['', ' \n\t ', null, undefined, 3, {}, []]) {
    assert.throws(() => message.ShowMessage(value), /texto no vacío/);
  }
});
