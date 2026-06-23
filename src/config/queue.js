// Configuracao da fila BullMQ.
// A Queue e o "lado produtor": e por ela que a API ADICIONA jobs.
// O Worker (lado consumidor) fica em outro arquivo/processo.

const { Queue } = require('bullmq');
const { connection } = require('./redis');

// Nome da fila. Worker e Queue precisam usar EXATAMENTE o mesmo nome para se enxergarem.
const QUEUE_NAME = 'events';

const eventQueue = new Queue(QUEUE_NAME, {
  connection,
  defaultJobOptions: {
    // Quantas vezes o BullMQ tenta processar um job antes de desistir.
    attempts: 3,
    // Backoff exponencial: espera 1s, depois 2s, depois 4s entre as tentativas.
    backoff: {
      type: 'exponential',
      delay: 1000,
    },
    // Mantemos os jobs concluidos/falhos no Redis para o endpoint de metricas
    // conseguir contar "completed" e "failed". Em producao real voce limitaria isso.
    removeOnComplete: false,
    removeOnFail: false,
  },
});

module.exports = { eventQueue, QUEUE_NAME };
