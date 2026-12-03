import { SocketClient } from '../../lib/SocketClient.js';

// Stub cliente para invocar métodos remotos de Operaciones
export class ProxyOperaciones extends SocketClient {
  // Construye jsonData para Operaciones.Sumar y lo envía por socket
  async Sumar(x, y) {
    const jsonData = {
      nameObject: 'Operaciones',
      nameMethod: 'Sumar',
      params: [x, y],
    };
    return this.send(jsonData);
  }

  // Construye jsonData para Operaciones.Restar y lo envía por socket
  async Restar(x, y) {
    const jsonData = {
      nameObject: 'Operaciones',
      nameMethod: 'Restar',
      params: [x, y],
    };
    return this.send(jsonData);
  }
}
