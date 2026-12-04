import { ProxyCli } from './proxies/ProxyCli.js';

// Cliente de prueba que consume servicios remotos mediante el proxy
async function main() {
  const cli = new ProxyCli();
  await cli.connect();

  try {
    console.log(await cli.Sumar(3, 4));
    console.log(await cli.Restar(10, 4));
    console.log(await cli.showMessage('Hola desde RSI'));
    // Message valida en el servidor: el transporte debe rechazar con el error remoto.
    try {
      await cli.showMessage('   ');
      throw new Error('El servidor aceptó un mensaje vacío');
    } catch (error) {
      if (error.message !== 'El mensaje debe ser un texto no vacío') throw error;
      console.log(`Error remoto esperado: ${error.message}`);
    }
  } finally {
    await cli.disconnect();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
