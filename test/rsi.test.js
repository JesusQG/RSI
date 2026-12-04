import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { SocketClient } from '../lib/SocketClient.js';
import { ServerSocket } from '../lib/ServerSocket.js';
import { Operaciones } from '../server/businessObjects/Operaciones.js';
import { Message } from '../server/businessObjects/Message.js';
import { ProxyOperaciones } from '../client/proxies/ProxyOperaciones.js';
import { ProxyCli } from '../client/proxies/ProxyCli.js';

// Verifica operaciones aritméticas y validación de enteros en Operaciones
test('Operaciones suma, resta y valida enteros', () => {
  const ops = new Operaciones();

  assert.equal(ops.Sumar(3, 4), 7);
  assert.equal(ops.Sumar(-5, 5), 0);
  assert.equal(ops.Restar(10, 4), 6);
  assert.equal(ops.Restar(4, 10), -6);

  assert.throws(() => ops.Sumar(1.5, 2), TypeError);
  assert.throws(() => ops.Restar('10', 4), TypeError);
  assert.throws(() => ops.Sumar(NaN, 1), TypeError);
});

// Verifica despacho por reflexión, tolerancia de casing y bloqueo de Object.prototype
test('ServerSocket.toProcess resuelve reflexión y protege Object.prototype', async () => {
  let getterCalls = 0;
  const mockMessage = {
    get sideEffect() {
      getterCalls += 1;
      throw new Error('No debe evaluarse');
    },
    ShowMessage(m) {
      return `OK: ${m}`;
    },
  };

  const server = new ServerSocket(0, 'localhost', {
    Operaciones: new Operaciones(),
    Message: mockMessage,
  });

  const exactRes = await server.toProcess({
    id: '1',
    nameObject: 'Operaciones',
    nameMethod: 'Sumar',
    params: [3, 4],
  });
  assert.deepEqual(exactRes, { id: '1', ok: true, result: 7, error: null });

  const caseInsensitiveRes = await server.toProcess({
    id: '2',
    nameObject: 'message',
    nameMethod: 'showMessage',
    params: ['hola'],
  });
  assert.deepEqual(caseInsensitiveRes, { id: '2', ok: true, result: 'OK: hola', error: null });
  assert.equal(getterCalls, 0);

  const protoAttempt = await server.toProcess({
    id: '3',
    nameObject: 'Operaciones',
    nameMethod: 'toString',
    params: [],
  });
  assert.equal(protoAttempt.ok, false);
  assert.match(protoAttempt.error, /Método no encontrado/);

  const constructorAttempt = await server.toProcess({
    id: '4',
    nameObject: 'Operaciones',
    nameMethod: 'constructor',
    params: [],
  });
  assert.equal(constructorAttempt.ok, false);

  const missingService = await server.toProcess({
    id: '5',
    nameObject: 'Desconocido',
    nameMethod: 'algo',
    params: [],
  });
  assert.equal(missingService.ok, false);
  assert.match(missingService.error, /Servicio no encontrado/);

  const arrayPayload = await server.toProcess([]);
  assert.deepEqual(arrayPayload, { id: null, ok: false, result: null, error: 'Solicitud inválida' });

  const nullServicesServer = new ServerSocket(0, 'localhost', null);
  const nullServicesRes = await nullServicesServer.toProcess({
    id: '6',
    nameObject: 'Operaciones',
    nameMethod: 'Sumar',
    params: [1, 2],
  });
  assert.equal(nullServicesRes.ok, false);
  assert.match(nullServicesRes.error, /Servicio no encontrado/);
});

// Verifica llamadas concurrentes TCP y propagación de errores usando ProxyOperaciones y ProxyCli
test('Comunicación TCP asíncrona con ProxyOperaciones y ProxyCli', async () => {
  const server = new ServerSocket(0, 'localhost', {
    Operaciones: new Operaciones(),
    Message: new Message(),
  });
  await server.connect();
  assert.ok(server.server.listenerCount('error') >= 1);

  const proxy = new ProxyOperaciones('localhost', server.port);
  const cli = new ProxyCli('localhost', server.port);

  try {
    await proxy.connect();
    await cli.connect();

    const results = await Promise.all([
      proxy.Sumar(3, 4),
      proxy.Restar(10, 4),
      proxy.Sumar(-2, 2),
      cli.Sumar(20, 22),
      cli.Restar(5, 8),
    ]);
    assert.deepEqual(results, [7, 6, 0, 42, -3]);

    await assert.rejects(() => proxy.Sumar('x', 2), /números enteros/);
    assert.equal(await cli.showMessage('hola'), 'Mensaje recibido: hola');
    await assert.rejects(() => cli.showMessage('   '), /texto no vacío/);

    assert.equal(await cli.Sumar(1, 2), 3);
  } finally {
    await proxy.disconnect();
    await cli.disconnect();
    await server.disconnect();
  }
});

// Verifica framing NDJSON, JSON malformado, cierre sin \n y respuestas no serializables en ServerSocket
test('ServerSocket maneja fragmentos NDJSON, JSON inválido y retornos no serializables', async () => {
  const server = new ServerSocket(0, 'localhost', {
    Operaciones: new Operaciones(),
    Broken: {
      circular() {
        const obj = {};
        obj.self = obj;
        return obj;
      },
    },
  });
  await Promise.all([server.connect(), server.connect()]);

  try {
    const rawResponses = await new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: 'localhost', port: server.port });
      socket.setEncoding('utf8');
      let data = '';

      socket.on('connect', () => {
        const msg1 = JSON.stringify({ id: 'a', nameObject: 'Operaciones', nameMethod: 'Sumar', params: [1, 2] });
        const msg2 = JSON.stringify({ id: 'b', nameObject: 'Operaciones', nameMethod: 'Restar', params: [9, 4] });
        const splitAt = Math.floor(msg1.length / 2);

        socket.write(msg1.slice(0, splitAt));
        setTimeout(() => {
          socket.write(`${msg1.slice(splitAt)}\n{malformed-json\n`);
          socket.end(msg2);
        }, 20);
      });

      socket.on('data', (chunk) => {
        data += chunk;
      });
      socket.on('error', reject);
      socket.on('end', () => {
        const parsed = data
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line));
        resolve(parsed);
      });
    });

    assert.equal(rawResponses.length, 3);
    const byId = new Map(rawResponses.map((r) => [r.id, r]));
    assert.deepEqual(byId.get('a'), { id: 'a', ok: true, result: 3, error: null });
    assert.deepEqual(byId.get('b'), { id: 'b', ok: true, result: 5, error: null });
    assert.equal(byId.get(null)?.ok, false);
    assert.match(byId.get(null)?.error, /JSON inválido/);

    const client = new SocketClient('localhost', server.port, 500);
    await client.connect();
    try {
      await assert.rejects(
        () => client.send({ nameObject: 'Broken', nameMethod: 'circular', params: [] }),
        /serializar respuesta/,
      );
      assert.equal(
        await client.send({ nameObject: 'Operaciones', nameMethod: 'Sumar', params: [4, 5] }),
        9,
      );
    } finally {
      await client.disconnect();
    }
  } finally {
    await Promise.all([server.disconnect(), server.disconnect()]);
  }
});

// Verifica NDJSON fragmentado en SocketClient, timeouts, colisión de ids y concurrencia de conexión
test('SocketClient maneja respuestas fragmentadas, timeouts, ids duplicados y concurrencia', async () => {
  const sockets = new Set();
  const rawServer = net.createServer((socket) => {
    sockets.add(socket);
    socket.setEncoding('utf8');
    let buffer = '';

    socket.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) {
          continue;
        }
        const req = JSON.parse(line);
        if (req.nameMethod === 'hang') {
          continue;
        }
        if (req.nameMethod === 'slow') {
          setTimeout(() => {
            if (!socket.destroyed) {
              socket.write(`${JSON.stringify({ id: req.id, ok: true, result: 'slow-ok', error: null })}\n`);
            }
          }, 60);
          continue;
        }

        const res1 = JSON.stringify({ id: req.id, ok: true, result: 11, error: null });
        const splitAt = Math.floor(res1.length / 2);
        socket.write(res1.slice(0, splitAt));
        setTimeout(() => {
          if (!socket.destroyed) {
            socket.write(`${res1.slice(splitAt)}\n`);
          }
        }, 15);
      }
    });

    socket.once('close', () => {
      sockets.delete(socket);
    });
  });

  await new Promise((resolve) => rawServer.listen(0, 'localhost', resolve));
  const { port } = rawServer.address();

  const client = new SocketClient('localhost', port, 80);
  try {
    await Promise.all([client.connect(), client.connect()]);
    assert.equal(sockets.size, 1);

    assert.equal(
      await client.send({ nameObject: 'Any', nameMethod: 'fragmented', params: [] }),
      11,
    );

    await assert.rejects(
      () => client.send({ nameObject: 'Any', nameMethod: 'hang', params: [] }),
      /Timeout esperando respuesta/,
    );
    assert.equal(client.pendingRequests.size, 0);

    await assert.rejects(
      () => client.send({ nameObject: 'Any', nameMethod: 'Sumar', params: [1n, 2n] }),
      TypeError,
    );
    assert.equal(client.pendingRequests.size, 0);

    await assert.rejects(() => client.send([]), TypeError);
    await assert.rejects(
      () => client.send({ id: NaN, nameObject: 'Any', nameMethod: 'x', params: [] }),
      TypeError,
    );

    const slowPromise = client.send({ id: 'dup', nameObject: 'Any', nameMethod: 'slow', params: [] });
    await assert.rejects(
      () => client.send({ id: 'dup', nameObject: 'Any', nameMethod: 'slow', params: [] }),
      /Ya existe una solicitud pendiente/,
    );
    assert.equal(await slowPromise, 'slow-ok');

    const disconnecting = client.disconnect();
    await assert.rejects(
      () => client.send({ nameObject: 'Any', nameMethod: 'fragmented', params: [] }),
      /no está conectado/,
    );
    await disconnecting;
  } finally {
    await client.disconnect();
    for (const sock of sockets) {
      sock.destroy();
    }
    await new Promise((resolve) => rawServer.close(resolve));
  }
});

// Verifica errores de ciclo de vida en SocketClient sin conexión y cierre durante connect()
test('SocketClient rechaza envíos sin conexión y puertos cerrados', async () => {
  const client = new SocketClient('localhost', 2000);
  await assert.rejects(() => client.send({ nameObject: 'Operaciones', nameMethod: 'Sumar', params: [1, 2] }), /connect\(\)/);

  const probe = new ServerSocket(0, 'localhost', {});
  await probe.connect();
  const closedPort = probe.port;
  await probe.disconnect();

  const unreachable = new SocketClient('localhost', closedPort);
  await assert.rejects(() => unreachable.connect());

  const liveServer = new ServerSocket(0, 'localhost', { Operaciones: new Operaciones() });
  await liveServer.connect();
  try {
    const cancelClient = new SocketClient('localhost', liveServer.port);
    const pendingConnect = cancelClient.connect();
    await cancelClient.disconnect();
    await assert.rejects(() => pendingConnect, /cancelada/);
    assert.equal(cancelClient.socket, null);
  } finally {
    await liveServer.disconnect();
  }
});
