import { ProxyCli } from './proxies/ProxyCli.js';

// Cliente de prueba que consume servicios remotos mediante el proxy
async function main() {
  const cli = new ProxyCli();
  await cli.connect();

  try {
    console.log(await cli.Sumar(3, 4));
    console.log(await cli.Restar(10, 4));
    console.log(await cli.showMessage('Hola desde RSI'));
  } finally {
    await cli.disconnect();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
