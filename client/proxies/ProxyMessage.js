import { SocketClient } from '../../lib/SocketClient.js';

// Stub cliente para invocar métodos remotos de Message
export class ProxyMessage extends SocketClient {
  // Construye jsonData para Message.showMessage y lo envía por socket
  async showMessage(m) {
    const jsonData = {
      nameObject: 'Message',
      nameMethod: 'showMessage',
      params: [m],
    };
    return this.send(jsonData);
  }
}
