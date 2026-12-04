import net from 'node:net';

// Busca un método propio o de prototipo del Business Object excluyendo Object.prototype y getters
function resolveMethod(target, methodName) {
  const normalizedTarget = methodName.toLowerCase();
  const seen = new Set();
  let fallbackName = null;
  let current = target;

  while (current && current !== Object.prototype) {
    for (const key of Object.getOwnPropertyNames(current)) {
      if (key === 'constructor' || seen.has(key)) {
        continue;
      }
      seen.add(key);

      const descriptor = Object.getOwnPropertyDescriptor(current, key);
      if (!descriptor || typeof descriptor.value !== 'function') {
        continue;
      }

      if (key === methodName) {
        return key;
      }
      if (!fallbackName && key.toLowerCase() === normalizedTarget) {
        fallbackName = key;
      }
    }
    current = Object.getPrototypeOf(current);
  }

  return fallbackName;
}

// Servidor TCP (Skeleton/ORB) que recibe solicitudes JSON y despacha por reflexión
export class ServerSocket {
  // Configura puerto, host y registro de Business Objects
  constructor(port = 2000, host = 'localhost', services = {}) {
    this.port = port;
    this.host = host;
    this.services = services;
    this.server = null;
    this.connectPromise = null;
    this.disconnectPromise = null;
    this.clients = new Set();
  }

  // Inicia la escucha TCP y atiende conexiones entrantes
  async connect() {
    while (this.disconnectPromise) {
      await this.disconnectPromise;
    }

    if (this.server) {
      return;
    }

    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.connectPromise = new Promise((resolve, reject) => {
      const server = net.createServer({ allowHalfOpen: true }, (socket) => {
        this.handleClientConnection(socket);
      });

      const onInitialError = (err) => {
        server.close();
        reject(err);
      };

      server.once('error', onInitialError);

      server.listen(this.port, this.host, () => {
        server.removeListener('error', onInitialError);
        // Mantiene un listener de error activo tras iniciar para evitar caídas no controladas
        server.on('error', () => {});
        const address = server.address();
        if (address && typeof address === 'object') {
          this.port = address.port;
        }
        this.server = server;
        resolve();
      });
    }).finally(() => {
      this.connectPromise = null;
    });

    return this.connectPromise;
  }

  // Configura lectura NDJSON y limpieza al conectarse un cliente TCP
  handleClientConnection(socket) {
    this.clients.add(socket);
    socket.setEncoding('utf8');

    let buffer = '';
    let inFlight = 0;
    let clientEnded = false;

    const finishHalfClosed = () => {
      if (clientEnded && inFlight === 0 && !socket.destroyed && !socket.writableEnded) {
        socket.end();
      }
    };

    const enqueueLine = (line) => {
      inFlight += 1;
      void this.dispatchLine(socket, line)
        .catch(() => {})
        .finally(() => {
          inFlight -= 1;
          finishHalfClosed();
        });
    };

    socket.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (line) {
          enqueueLine(line);
        }
      }
    });

    socket.on('end', () => {
      clientEnded = true;
      const remaining = buffer.trim();
      buffer = '';
      if (remaining) {
        enqueueLine(remaining);
      } else {
        finishHalfClosed();
      }
    });

    // Evita que errores de red de un cliente (p. ej. ECONNRESET) tumben el servidor
    socket.on('error', () => {});

    socket.once('close', () => {
      this.clients.delete(socket);
    });
  }

  // Parsea una línea NDJSON, la procesa por reflexión y envía la respuesta
  async dispatchLine(socket, line) {
    let request;
    try {
      request = JSON.parse(line);
    } catch {
      this.writeResponse(socket, {
        id: null,
        ok: false,
        result: null,
        error: 'JSON inválido en la solicitud',
      });
      return;
    }

    try {
      const response = await this.toProcess(request);
      this.writeResponse(socket, response);
    } catch (err) {
      const requestId = request && typeof request === 'object' && !Array.isArray(request) ? (request.id ?? null) : null;
      this.writeResponse(socket, {
        id: requestId,
        ok: false,
        result: null,
        error: err instanceof Error ? (err.message || err.name) : String(err),
      });
    }
  }

  // Serializa y envía una respuesta NDJSON con respaldo seguro si falla la serialización
  writeResponse(socket, response) {
    if (socket.destroyed || !socket.writable) {
      return;
    }

    let serialized;
    try {
      serialized = `${JSON.stringify(response)}\n`;
    } catch (err) {
      const safeId = typeof response?.id === 'string' || typeof response?.id === 'number' ? response.id : null;
      serialized = `${JSON.stringify({
        id: safeId,
        ok: false,
        result: null,
        error: `Error al serializar respuesta: ${err instanceof Error ? err.message : String(err)}`,
      })}\n`;
    }

    try {
      socket.write(serialized, 'utf8');
    } catch {
      // El socket puede haberse cerrado entre la verificación y la escritura
    }
  }

  // Busca un servicio registrado por nombre exacto o insensible a mayúsculas
  resolveService(nameObject) {
    if (!this.services || typeof this.services !== 'object') {
      return null;
    }

    let candidate = null;
    if (Object.hasOwn(this.services, nameObject)) {
      candidate = this.services[nameObject];
    } else {
      const normalized = nameObject.toLowerCase();
      for (const key of Object.keys(this.services)) {
        if (key.toLowerCase() === normalized) {
          candidate = this.services[key];
          break;
        }
      }
    }

    if (!candidate || (typeof candidate !== 'object' && typeof candidate !== 'function')) {
      return null;
    }
    return candidate;
  }

  // Detiene el servidor TCP y cierra todas las conexiones activas
  async disconnect() {
    if (this.disconnectPromise) {
      return this.disconnectPromise;
    }

    this.disconnectPromise = (async () => {
      if (this.connectPromise) {
        await this.connectPromise.catch(() => {});
      }

      const server = this.server;
      if (!server) {
        for (const client of this.clients) {
          client.destroy();
        }
        this.clients.clear();
        return;
      }

      this.server = null;
      await new Promise((resolve) => {
        server.close(() => resolve());
        for (const client of this.clients) {
          client.destroy();
        }
        this.clients.clear();
        server.closeAllConnections?.();
      });
    })().finally(() => {
      this.disconnectPromise = null;
    });

    return this.disconnectPromise;
  }

  // Resuelve nameObject y nameMethod por reflexión y retorna la respuesta del contrato
  async toProcess(jsonData) {
    const isPlainObject = Boolean(jsonData && typeof jsonData === 'object' && !Array.isArray(jsonData));
    const requestId = isPlainObject ? (jsonData.id ?? null) : null;

    if (!isPlainObject) {
      return { id: requestId, ok: false, result: null, error: 'Solicitud inválida' };
    }

    const { nameObject, nameMethod, params } = jsonData;

    if (typeof nameObject !== 'string' || !nameObject.trim()) {
      return { id: requestId, ok: false, result: null, error: 'nameObject es obligatorio' };
    }

    if (typeof nameMethod !== 'string' || !nameMethod.trim()) {
      return { id: requestId, ok: false, result: null, error: 'nameMethod es obligatorio' };
    }

    if (params !== undefined && !Array.isArray(params)) {
      return { id: requestId, ok: false, result: null, error: 'params debe ser un arreglo' };
    }

    try {
      const service = this.resolveService(nameObject.trim());
      if (!service) {
        return { id: requestId, ok: false, result: null, error: `Servicio no encontrado: ${nameObject}` };
      }

      const resolvedMethod = resolveMethod(service, nameMethod.trim());
      if (!resolvedMethod) {
        return {
          id: requestId,
          ok: false,
          result: null,
          error: `Método no encontrado: ${nameObject}.${nameMethod}`,
        };
      }

      const result = await Reflect.apply(service[resolvedMethod], service, params ?? []);
      return {
        id: requestId,
        ok: true,
        result: result === undefined ? null : result,
        error: null,
      };
    } catch (err) {
      return {
        id: requestId,
        ok: false,
        result: null,
        error: err instanceof Error ? (err.message || err.name) : String(err),
      };
    }
  }
}
