// Servidor TCP (Skeleton/ORB) que recibe solicitudes JSON y despacha por reflexión
export class ServerSocket {
  // Configura puerto, host y registro de Business Objects
  constructor(port = 2000, host = 'localhost', services = {}) {
    this.port = port;
    this.host = host;
    this.services = services;
    this.server = null;
  }

  // Inicia la escucha TCP y atiende mensajes entrantes
  async connect() {
    throw new Error('TODO: implementar ServerSocket.connect() con node:net');
  }

  // Detiene el servidor TCP y cierra conexiones abiertas
  async disconnect() {
    throw new Error('TODO: implementar ServerSocket.disconnect()');
  }

  // Resuelve nameObject y nameMethod por reflexión y retorna el resultado
  async toProcess(jsonData) {
    throw new Error('TODO: implementar ServerSocket.toProcess(jsonData)');
  }
}
