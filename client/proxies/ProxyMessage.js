// Generado por compiler/sdlCompiler.js. Edita el SDL y vuelve a compilar.
import { SocketClient } from '../../lib/SocketClient.js';

export class ProxyMessage extends SocketClient {
  constructor(host = "localhost", port = 2000) {
    super(host, port);
  }

  async showMessage(m) {
    return this.send({
      nameObject: "Message",
      nameMethod: "showMessage",
      params: [m],
    });
  }
}
