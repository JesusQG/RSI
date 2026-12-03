// Cliente TCP base para enviar solicitudes JSON y esperar respuestas asíncronas
export class SocketClient {
  // Inicializa la configuración de conexión hacia el servidor
  constructor(host = 'localhost', port = 2000) {
    this.host = host;
    this.port = port;
    this.socket = null;
  }

  // Abre la conexión TCP con el servidor RSI
  async connect() {
    throw new Error('TODO: implementar SocketClient.connect() con node:net');
  }

  // Cierra la conexión TCP activa
  async disconnect() {
    throw new Error('TODO: implementar SocketClient.disconnect()');
  }

  // Envía jsonData serializado por TCP y resuelve con la respuesta del servidor
  async send(jsonData) {
    throw new Error('TODO: implementar SocketClient.send(jsonData)');
  }
}
