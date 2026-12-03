import { ProxyOperaciones } from './ProxyOperaciones.js';
import { ProxyMessage } from './ProxyMessage.js';

// Fachada cliente unificada compatible con `new ProxyCli()`
export class ProxyCli {
  // Inicializa los stubs generados para los servicios configurados
  constructor(host = 'localhost', port = 2000) {
    this.operaciones = new ProxyOperaciones(host, port);
    this.message = new ProxyMessage(host, port);
  }

  // Conecta los stubs activos al servidor RSI
  async connect() {
    await Promise.all([this.operaciones.connect(), this.message.connect()]);
  }

  // Desconecta los stubs activos del servidor RSI
  async disconnect() {
    await Promise.all([this.operaciones.disconnect(), this.message.disconnect()]);
  }

  // Delega Sumar al stub ProxyOperaciones
  async Sumar(x, y) {
    return this.operaciones.Sumar(x, y);
  }

  // Delega Restar al stub ProxyOperaciones
  async Restar(x, y) {
    return this.operaciones.Restar(x, y);
  }

  // Delega showMessage al stub ProxyMessage
  async showMessage(m) {
    return this.message.showMessage(m);
  }
}
