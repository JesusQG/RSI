// Generado por compiler/sdlCompiler.js. Edita el SDL y vuelve a compilar.
import { ProxyOperaciones } from './ProxyOperaciones.js';
import { ProxyMessage } from './ProxyMessage.js';

export class ProxyCli {
  constructor(host, port) {
    this._proxies = [];
    this._proxies[0] = new ProxyOperaciones(host ?? "localhost", port ?? 2000);
    this._proxies[1] = new ProxyMessage(host ?? "localhost", port ?? 2000);
  }

  get operaciones() { return this._proxies[0]; }
  get message() { return this._proxies[1]; }

  async connect() {
    try {
      for (const proxy of this._proxies) await proxy.connect();
    } catch (error) {
      await Promise.allSettled(this._proxies.map((proxy) => proxy.disconnect()));
      throw error;
    }
  }

  async disconnect() {
    const results = await Promise.allSettled(this._proxies.map((proxy) => proxy.disconnect()));
    const errors = results.filter((result) => result.status === 'rejected').map((result) => result.reason);
    if (errors.length) throw new AggregateError(errors, 'No se pudieron cerrar todos los proxies');
  }

  async Sumar(x, y) {
    return this._proxies[0].Sumar(x, y);
  }

  async Restar(x, y) {
    return this._proxies[0].Restar(x, y);
  }

  async showMessage(m) {
    return this._proxies[1].showMessage(m);
  }
}
