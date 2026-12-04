// Generado por compiler/sdlCompiler.js. Edita el SDL y vuelve a compilar.
import { SocketClient } from '../../lib/SocketClient.js';

export class ProxyOperaciones extends SocketClient {
  constructor(host = "localhost", port = 2000) {
    super(host, port);
  }

  async Sumar(x, y) {
    return this.send({
      nameObject: "Operaciones",
      nameMethod: "Sumar",
      params: [x, y],
    });
  }

  async Restar(x, y) {
    return this.send({
      nameObject: "Operaciones",
      nameMethod: "Restar",
      params: [x, y],
    });
  }
}
