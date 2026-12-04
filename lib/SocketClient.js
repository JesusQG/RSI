import net from 'node:net';

// Cliente TCP base para enviar solicitudes JSON y esperar respuestas asíncronas
export class SocketClient {
  // Inicializa la configuración de conexión hacia el servidor
  constructor(host = 'localhost', port = 2000, timeoutMs = 10000) {
    this.host = host;
    this.port = port;
    this.timeoutMs = timeoutMs;
    this.socket = null;
    this.connectingSocket = null;
    this.connectPromise = null;
    this.disconnectPromise = null;
    this.buffer = '';
    this.requestCounter = 0;
    this.pendingRequests = new Map();
  }

  // Abre la conexión TCP con el servidor RSI evitando conexiones duplicadas
  async connect() {
    while (this.disconnectPromise) {
      await this.disconnectPromise;
    }

    if (this.socket && !this.socket.destroyed && !this.socket.writableEnded) {
      return;
    }

    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.connectPromise = new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: this.host, port: this.port });
      this.connectingSocket = socket;
      socket.setEncoding('utf8');

      const cleanupInitial = () => {
        socket.removeListener('connect', onConnect);
        socket.removeListener('error', onInitialError);
        socket.removeListener('close', onInitialClose);
        if (this.connectingSocket === socket) {
          this.connectingSocket = null;
        }
      };

      const onConnect = () => {
        cleanupInitial();
        this.socket = socket;
        this.buffer = '';
        this.attachSocketListeners(socket);
        resolve();
      };

      const onInitialError = (err) => {
        cleanupInitial();
        socket.destroy();
        reject(err);
      };

      const onInitialClose = () => {
        cleanupInitial();
        reject(new Error('Conexión cancelada antes de completarse'));
      };

      socket.once('connect', onConnect);
      socket.once('error', onInitialError);
      socket.once('close', onInitialClose);
    }).finally(() => {
      this.connectPromise = null;
    });

    return this.connectPromise;
  }

  // Registra listeners de datos, error y cierre sobre el socket activo
  attachSocketListeners(socket) {
    socket.on('data', (chunk) => {
      this.handleData(chunk);
    });

    socket.on('error', (err) => {
      this.rejectAllPending(err);
    });

    socket.once('close', () => {
      if (this.socket === socket) {
        this.socket = null;
      }
      this.buffer = '';
      this.rejectAllPending(new Error('Conexión TCP cerrada'));
    });
  }

  // Procesa fragmentos NDJSON entrantes y resuelve promesas por id
  handleData(chunk) {
    this.buffer += chunk;
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        continue;
      }

      let response;
      try {
        response = JSON.parse(line);
      } catch {
        continue;
      }

      const pending = this.pendingRequests.get(response?.id);
      if (!pending) {
        continue;
      }

      this.pendingRequests.delete(response.id);
      clearTimeout(pending.timer);

      if (response.ok) {
        pending.resolve(response.result);
      } else {
        pending.reject(new Error(response.error || 'Error remoto desconocido'));
      }
    }
  }

  // Rechaza las solicitudes pendientes cuando la conexión se cierra o falla
  rejectAllPending(err) {
    for (const pending of this.pendingRequests.values()) {
      clearTimeout(pending.timer);
      pending.reject(err);
    }
    this.pendingRequests.clear();
  }

  // Cierra la conexión TCP activa o en progreso de forma limpia
  async disconnect() {
    if (this.disconnectPromise) {
      return this.disconnectPromise;
    }

    this.disconnectPromise = (async () => {
      if (this.connectingSocket && !this.connectingSocket.destroyed) {
        this.connectingSocket.destroy();
        await this.connectPromise?.catch(() => {});
      }

      this.rejectAllPending(new Error('Conexión cerrada por el cliente'));

      const socket = this.socket;
      if (!socket || socket.destroyed) {
        this.socket = null;
        this.buffer = '';
        return;
      }

      await new Promise((resolve) => {
        // Evita bloqueo indefinido si el extremo remoto no cierra el socket
        const fallback = setTimeout(() => {
          if (!socket.destroyed) {
            socket.destroy();
          }
        }, 200);
        fallback.unref?.();

        socket.once('close', () => {
          clearTimeout(fallback);
          if (this.socket === socket) {
            this.socket = null;
          }
          this.buffer = '';
          resolve();
        });

        socket.end();
      });
    })().finally(() => {
      this.disconnectPromise = null;
    });

    return this.disconnectPromise;
  }

  // Genera o valida el id único de correlación de la solicitud
  resolveRequestId(rawId) {
    if (rawId === undefined || rawId === null) {
      let generated = `req-${++this.requestCounter}`;
      while (this.pendingRequests.has(generated)) {
        generated = `req-${++this.requestCounter}`;
      }
      return generated;
    }

    if (typeof rawId !== 'string' && !(typeof rawId === 'number' && Number.isFinite(rawId))) {
      throw new TypeError('jsonData.id debe ser un string o número finito');
    }

    if (this.pendingRequests.has(rawId)) {
      throw new Error(`Ya existe una solicitud pendiente con id ${rawId}`);
    }

    return rawId;
  }

  // Envía jsonData serializado por NDJSON y resuelve con el resultado remoto
  async send(jsonData) {
    if (!this.socket || this.socket.destroyed || this.socket.writableEnded || this.disconnectPromise) {
      throw new Error('SocketClient no está conectado. Llama a connect() primero.');
    }

    if (!jsonData || typeof jsonData !== 'object' || Array.isArray(jsonData)) {
      throw new TypeError('jsonData debe ser un objeto válido');
    }

    const id = this.resolveRequestId(jsonData.id);
    const serialized = `${JSON.stringify({ ...jsonData, id })}\n`;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error(`Timeout esperando respuesta para ${id}`));
      }, this.timeoutMs);

      this.pendingRequests.set(id, { resolve, reject, timer });

      try {
        this.socket.write(serialized, 'utf8', (err) => {
          if (err && this.pendingRequests.has(id)) {
            clearTimeout(timer);
            this.pendingRequests.delete(id);
            reject(err);
          }
        });
      } catch (err) {
        clearTimeout(timer);
        this.pendingRequests.delete(id);
        reject(err);
      }
    });
  }
}
