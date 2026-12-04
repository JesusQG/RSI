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
    console.log('showMessage =>', await cli.showMessage('Hola desde RSI'));

    // Verifica propagación de error remoto desde el Business Object Message
    try {
      await cli.showMessage('   ');
      throw new Error('El servidor aceptó un mensaje vacío');
    } catch (error) {
      if (error.message !== 'El mensaje debe ser un texto no vacío') {
        throw error;
      }
      console.log(`Error remoto esperado: ${error.message}`);
    }
  } finally {
    await cli.disconnect();
  }
}

main().catch((err) => {
  console.error(formatError(err));
  process.exitCode = 1;
});
