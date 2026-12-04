# RSI — Remote Service Invoke

Implementación educativa en **Node.js** de una arquitectura **RSI (Remote Service Invoke)** inspirada en el modelo clásico **IDL / Stubs / Skeletons / ORB sobre TCP/IP**.

## Propósito del proyecto

A diferencia de los microservicios convencionales sobre HTTP/REST, el objetivo de **RSI** es lograr **transparencia de red** en llamadas remotas: que el código cliente pueda invocar métodos de un servicio remoto de forma casi idéntica a un objeto local (`await cli.Sumar(3, 4)`), delegando a los **proxies (stubs)** la serialización en JSON y a un **ServerSocket (skeleton)** la recepción TCP y el despacho dinámico por **reflexión** hacia los **Business Objects (`B.O`)**.

### Flujo de la arquitectura
1. **SDL (`Service Definition Language`)**: archivo declarativo (`sdl/services.sdl`) con directivas `@host`, `@port`, `@class`, `@method`, `@endClass`, `@endHost`.
2. **Compilador SDL (`compiler/sdlCompiler.js`)**: lee el `.sdl` y genera los stubs de cliente (`client/proxies/`).
3. **Lado Cliente**:
   - `SocketClient` gestiona la conexión TCP (`connect`, `disconnect`, `send`).
   - Los proxies (`ProxyOperaciones`, `ProxyMessage`, unificados en `ProxyCli`) construyen el payload JSON y esperan la respuesta asíncrona.
4. **Lado Servidor**:
   - `ServerSocket` escucha conexiones TCP (`connect`, `disconnect`) y ejecuta `toProcess(jsonData)`.
   - Mediante **reflexión**, localiza el Business Object (`Operaciones`, `Message`), ejecuta el método con `params` y devuelve la respuesta al cliente.

## Stack y decisiones técnicas

- **Runtime**: **Node.js** (`>=20`, ES Modules `"type": "module"`), usando únicamente módulos nativos (`node:net`, `node:fs/promises`, `node:path`, `node:url`) sin frameworks externos.
- **Asincronía**: toda comunicación TCP y llamada remota en proxies y servidor es asíncrona con `async/await` y `Promise`.
- **Proxies y nombres de métodos**:
  - Cada `@class <Nombre>` del SDL genera su clase `Proxy<Nombre>` heredando de `SocketClient`.
  - `ProxyCli` actúa como fachada unificada compatible con `new ProxyCli()`.
  - El servidor resuelve métodos respetando el SDL y tolerando diferencias de mayúsculas/minúsculas (ej. `showMessage` ↔ `ShowMessage`) durante la reflexión.
- **Tipos SDL y protocolo TCP**:
  - Los tipos declarados en el SDL (`int`, `integer`, o parámetros sin tipo como `showMessage(m)`) funcionan como metadata/validación ligera opcional.
  - Los mensajes JSON viajan sobre TCP delimitados por salto de línea (**NDJSON**: `JSON.stringify(msg) + '\n'`).

## Microservicios de prueba (máximo 2)

En una arquitectura RSI/ORB, cada "servicio" se modela como un **Business Object (`B.O`)** publicado mediante su contrato en el `SDL`. Para probar el sistema de forma clara y manejable, el proyecto define **2 servicios simples**:

1. **`Operaciones`**: cálculo aritmético básico (`Sumar(x, y)`, `Restar(x, y)`).
2. **`Message`**: envío/procesamiento de mensajes (`showMessage(m)`).

Por defecto, ambos `B.O` comparten el mismo `@host:localhost` y `@port:2000` dentro de `ServerSocket` (siguiendo el diagrama base). Si más adelante se quieren ejecutar como procesos separados, basta con declarar puertos distintos en el `SDL` (por ejemplo `2000` y `2001`) y levantar dos instancias de `ServerSocket`.

## Estructura base del proyecto

```text
RSI/
├── sdl/
│   └── services.sdl                 # Contrato de servicios en SDL
├── compiler/
│   └── sdlCompiler.js               # Compilador SDL -> generador de proxies
├── lib/
│   ├── SocketClient.js              # Transporte TCP cliente (Stub base)
│   └── ServerSocket.js              # Transporte TCP servidor + reflexión (Skeleton/ORB)
├── server/
│   ├── businessObjects/
│   │   ├── Operaciones.js           # Business Object 1
│   │   └── Message.js               # Business Object 2
│   └── index.js                     # Arranque del servidor RSI
├── client/
│   ├── proxies/
│   │   ├── ProxyOperaciones.js      # Stub de Operaciones
│   │   ├── ProxyMessage.js          # Stub de Message
│   │   └── ProxyCli.js              # Fachada cliente unificada
│   └── index.js                     # Cliente consumidor de prueba
├── README.md
├── CONTRIBUTING.md
└── package.json
```

> **Estado actual**: integración completa en marcha — implementados el transporte TCP/ORB (`SocketClient`, `ServerSocket`), el compilador SDL (`compiler/sdlCompiler.js`), los proxies generados (`client/proxies/`) y ambos Business Objects (`Operaciones` y `Message`). La división de tareas y el contrato entre módulos están detallados en [CONTRIBUTING.md](./CONTRIBUTING.md).

## Compilación y validación

No requiere instalar dependencias. Con Node.js >=20:

```bash
npm run compile
npm test
```

El compilador valida `sdl/services.sdl` antes de regenerar `client/proxies/` (`ProxyOperaciones.js`, `ProxyMessage.js`, `ProxyCli.js`), conserva nombres y tipos opcionales como metadatos, y permite sobrescribir host/puerto mediante `new ProxyCli(host, port)`. Las reglas de negocio se validan en cada Business Object (`Operaciones` exige enteros; `Message.ShowMessage` exige texto no vacío).

## Scripts disponibles

```bash
npm run compile       # Ejecuta el compilador SDL (compiler/sdlCompiler.js)
npm run start:server  # Inicia el servidor RSI (server/index.js)
npm run start:client  # Ejecuta el cliente de prueba (client/index.js)
npm test              # Ejecuta todas las pruebas unitarias e integración
```
