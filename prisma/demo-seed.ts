import { db } from "../lib/db";
import { runDemoReset } from "../lib/demo";

runDemoReset()
  .then(() => console.log("Cenário de demonstração criado."))
  .catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => db.$disconnect());
