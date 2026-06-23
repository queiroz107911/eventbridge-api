// Ponto de entrada do WORKER (processo 2, separado da API).
// Roda com: npm run worker
//
// Por que processo separado? Assim o trabalho pesado (processar a fila) nao compete
// por CPU com o atendimento das requisicoes HTTP. Em producao voce poderia ter 1 API
// e N workers escalando de forma independente.

require('dotenv').config();
const { createEventWorker } = require('./workers/eventWorker');
const logger = require('./utils/logger');

const worker = createEventWorker();

logger.info('Worker iniciado e aguardando jobs', { queue: 'events' });

// Encerramento gracioso: ao receber SIGINT (Ctrl+C) ou SIGTERM (docker stop),
// fechamos o worker para terminar jobs em andamento antes de sair.
async function shutdown(signal) {
  logger.info('Encerrando worker...', { signal });
  await worker.close();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
