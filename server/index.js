import { ServerSocket } from '../lib/ServerSocket.js';
import { Operaciones } from './businessObjects/Operaciones.js';
import { Message } from './businessObjects/Message.js';

// Registra los Business Objects disponibles e inicia el ServerSocket
async function main() {
  const services = {
    Operaciones: new Operaciones(),
    Message: new Message(),
  };

  const server = new ServerSocket(2000, 'localhost', services);
  await server.connect();
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
