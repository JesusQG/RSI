# Guía de Contribución y División de Trabajo (`RSI`)

Este proyecto se desarrolla entre **2 integrantes**: **Jesus Quintero** y **Jose Guillermo**.

## Premisa de trabajo (para que ninguno se pierda)

No dividimos el trabajo en *"tú haces backend y yo frontend"*. La premisa es **propiedad mixta por flujo**:

> **Cada integrante implementa 1 componente central de la arquitectura RSI + 1 microservicio completo de punta a punta (Business Object + Proxy + prueba en Cliente).**

Así ambos entienden y construyen tanto la infraestructura distribuida como el consumo desde el cliente, y pueden avanzar en paralelo sin bloquearse gracias al **contrato compartido** definido abajo.

---

## Stack y reglas técnicas acordadas

- **Node.js** (`>=20`) con **ES Modules** (`import` / `export`, `"type": "module"`).
- **Cero dependencias externas** para el núcleo (usar `node:net`, `node:fs/promises`, `node:path`, `node:url`).
- **Asincronía obligatoria**: `connect()`, `disconnect()`, `send()`, `toProcess()` y los métodos de los proxies retornan `Promise` (`async/await`).
- **Framing TCP**: **NDJSON** (cada paquete JSON termina en `\n` para evitar cortes o pegado de chunks en TCP).

---

## Contrato Compartido (no romper sin avisar al otro)

Mientras respetemos estas 3 interfaces, la parte de Jesus y la de Jose Guillermo encajarán al integrarse:

### 1. Formato de Solicitud (Cliente → Servidor)
```json
{
  "id": "req-1",
  "nameObject": "Operaciones",
  "nameMethod": "Sumar",
  "params": [3, 4]
}
```
*(El campo `id` permite correlacionar varias llamadas asíncronas sobre la misma conexión TCP).*

### 2. Formato de Respuesta (Servidor → Cliente)
```json
{
  "id": "req-1",
  "ok": true,
  "result": 7,
  "error": null
}
```
Si ocurre un error (clase inexistente, método no encontrado o fallo interno), responder con `ok: false`, `result: null` y `error: "<mensaje>"`.

### 3. Firmas base de infraestructura
- `SocketClient(host, port)`: `async connect()`, `async disconnect()`, `async send(jsonData)`.
- `ServerSocket(port, host, services)`: `async connect()`, `async disconnect()`, `async toProcess(jsonData)`.
- `sdl/services.sdl`: sintaxis `@host`, `@port`, `@class`, `@method`, `@endClass`, `@endHost`.

---

## Reparto de responsabilidades

### Integrante 1: Jesus Quintero
**Foco de arquitectura (Transporte TCP + Skeleton/Reflexión) + Servicio `Operaciones`**

1. **Arquitectura — Transporte y ORB**:
   - `lib/SocketClient.js`: conexión TCP con `node:net`, envío NDJSON, cola/mapa de promesas pendientes por `id` y cierre limpio en `disconnect()`.
   - `lib/ServerSocket.js`: servidor TCP, lectura NDJSON por socket y método `toProcess(jsonData)` usando **reflexión** sobre `this.services[nameObject]` (buscando el método exacto o tolerando diferencias de mayúsculas como `showMessage` ↔ `ShowMessage`).
   - `server/index.js`: instanciar los Business Objects y levantar `ServerSocket`.
2. **Servicio & Cliente — Microservicio 1 (`Operaciones`)**:
   - `server/businessObjects/Operaciones.js`: implementar `Sumar(x, y)` y `Restar(x, y)` (validación numérica básica).
   - `client/proxies/ProxyOperaciones.js`: mantenerlo como stub de referencia (usado como plantilla para el generador del compilador).
   - `client/index.js`: pruebas de invocación remota para `Operaciones` (`await cli.Sumar(3, 4)`, `await cli.Restar(10, 4)`).

### Integrante 2: Jose Guillermo
**Foco de arquitectura (Compilador SDL + Generación de Stubs) + Servicio `Message`**

1. **Arquitectura — Compilador SDL (`compiler/sdlCompiler.js`)**:
   - `sdl/services.sdl`: mantener la especificación oficial de los servicios (máx. 2 servicios: `Operaciones` y `Message`).
   - `parseSDL(sdlContent)`: leer bloques `@host`, `@port`, `@class`, `@method`, `@endClass`, `@endHost` y extraer clases, métodos, parámetros y tipos opcionales.
   - `generateProxyCode(...)` y `compileSDL(...)`: generar automáticamente los archivos en `client/proxies/Proxy<Clase>.js` (siguiendo la estructura de `ProxyOperaciones.js` con `async` + `this.send(jsonData)`) y actualizar `client/proxies/ProxyCli.js`.
2. **Servicio & Cliente — Microservicio 2 (`Message`)**:
   - `server/businessObjects/Message.js`: implementar `ShowMessage(m)` (procesar/registrar el mensaje y devolver confirmación o texto formateado).
   - `client/proxies/ProxyMessage.js`: validar que el compilador lo genere correctamente desde `sdl/services.sdl`.
   - `client/proxies/ProxyCli.js` y `client/index.js`: integrar y probar `await cli.showMessage(...)` junto con manejo de errores remotos.

---

## Orden recomendado en 3 hitos

1. **Hito 1 — Acuerdo inicial (juntos, 10 min)**
   - Revisar `sdl/services.sdl` y confirmar el contrato JSON (`id`, `nameObject`, `nameMethod`, `params` / `ok`, `result`, `error`).
2. **Hito 2 — Trabajo en paralelo**
   - **Jesus** implementa `SocketClient` + `ServerSocket` + `Operaciones.js` y prueba el flujo TCP directo con `ProxyOperaciones.js` ya incluido en el esqueleto.
   - **Jose Guillermo** implementa `compiler/sdlCompiler.js` + `Message.js` verificando que `npm run compile` genere `ProxyOperaciones.js`, `ProxyMessage.js` y `ProxyCli.js` con exactamente la firma esperada por `SocketClient`.
3. **Hito 3 — Integración End-to-End**
   - Ejecutar `npm run compile` para regenerar stubs desde el `.sdl`.
   - Levantar el servidor con `npm run start:server`.
   - Ejecutar `npm run start:client` y verificar ambos microservicios (`Operaciones` y `Message`) funcionando sobre TCP.

---

## Flujo Git sugerido

- Trabajar en ramas descriptivas (por ejemplo `feat/tcp-orb-operaciones` y `feat/sdl-compiler-message`) y hacer merge hacia `main` al cerrar cada hito.
- No incluir carpetas temporales ni archivos personales en el commit (`node_modules/`, `.env`, `*.log` ya están en `.gitignore`).
