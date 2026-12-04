import { ServerSocket } from '../lib/ServerSocket.js';
import { Operaciones } from './businessObjects/Operaciones.js';
import { Message } from './businessObjects/Message.js';

// Extrae un mensaje legible ante fallos de arranque o cierre
function formatError(err) {
  return err instanceof Error ? (err.message || err.code || err.name) : String(err);
}

// Registra los Business Objects disponibles e inicia el ServerSocket
async function main() {
  const services = {
    Operaciones: new Operaciones(),
    Message: new Message(),
  };

  const server = new ServerSocket(2000, 'localhost', services);
  await server.connect();
  console.log(`Servidor RSI escuchando en ${server.host}:${server.port}`);

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    process.removeListener('SIGINT', shutdown);
    process.removeListener('SIGTERM', shutdown);

    try {
      await server.disconnect();
    } catch (err) {
      console.error('Error al cerrar el servidor:', formatError(err));
      process.exitCode = 1;
    } finally {
      process.exit();
    }
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(formatError(err));
  process.exitCode = 1;
});
