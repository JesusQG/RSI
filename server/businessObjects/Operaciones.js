// Valida que ambos operandos sean números enteros según el contrato SDL
function assertIntegers(x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    throw new TypeError('Los parámetros x e y deben ser números enteros');
  }
}

// Business Object para operaciones aritméticas remotas
export class Operaciones {
  // Suma dos números enteros
  Sumar(x, y) {
    assertIntegers(x, y);
    return x + y;
  }

  // Resta dos números enteros
  Restar(x, y) {
    assertIntegers(x, y);
    return x - y;
  }
}
