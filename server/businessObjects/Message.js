// Business Object para manejo de mensajes remotos
export class Message {
  // Procesa o muestra el mensaje recibido
  ShowMessage(m) {
    if (typeof m !== 'string' || !m.trim()) {
      throw new TypeError('El mensaje debe ser un texto no vacío');
    }
    return `Mensaje recibido: ${m.trim()}`;
  }
}
