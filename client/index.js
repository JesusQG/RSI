import { ProxyCli } from './proxies/ProxyCli.js';

// Formatea errores de conexión incluyendo AggregateError sin mensaje en localhost
function formatError(err) {
  if (err instanceof AggregateError && !err.message && err.errors?.length) {
    return err.errors.map((e) => e.message || e.code || String(e)).join(' | ');
  }
  return err instanceof Error ? (err.message || err.code || err.name) : String(err);
}

// Cliente de prueba que consume servicios remotos mediante el proxy
async function main() {
  const cli = new ProxyCli();

  try {
    await cli.connect();
    console.log('Sumar(3, 4) =>', await cli.Sumar(3, 4));
    console.log('Restar(10, 4) =>', await cli.Restar(10, 4));

    try {
      console.log('showMessage =>', await cli.showMessage('Hola desde RSI'));
    } catch (err) {
      console.warn('Message pendiente (parte de Jose Guillermo):', formatError(err));
    }
  } finally {
    await cli.disconnect();
  }
}

main().catch((err) => {
  console.error(formatError(err));
  process.exitCode = 1;
});
