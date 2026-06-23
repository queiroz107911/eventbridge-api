// Worker de eventos: o "lado consumidor" da fila.
// Ele fica ouvindo a fila 'events' e, para cada job, executa o processor certo
// conforme o tipo do evento, atualizando o status no banco em cada etapa.

const { Worker } = require('bullmq');
const { connection } = require('../config/redis');
const { QUEUE_NAME } = require('../config/queue');
const eventRepository = require('../repositories/eventRepository');
const logger = require('../utils/logger');

const { processEmail } = require('./processors/emailProcessor');
const { processReport } = require('./processors/reportProcessor');
const { processDataSync } = require('./processors/dataSyncProcessor');

// Mapa tipo de evento -> funcao que sabe processa-lo.
// Adicionar um novo tipo no futuro = adicionar uma linha aqui + um processor.
const processors = {
  EMAIL_NOTIFICATION: processEmail,
  REPORT_GENERATION: processReport,
  DATA_SYNC: processDataSync,
};

// Funcao que processa UM job. Exportada separada do Worker para poder ser testada
// sem precisar subir Redis (testes unitarios chamam handleJob direto, com mocks).
async function handleJob(job) {
  const { eventId, type, payload } = job.data;

  // Marca PROCESSING e incrementa tentativas (no banco) no inicio de cada tentativa.
  await eventRepository.incrementAttempts(eventId);

  const processor = processors[type];
  if (!processor) {
    // Tipo desconhecido nao deve ser "retryado" eternamente, mas para simplificar
    // deixamos o BullMQ tratar como falha comum.
    throw new Error(`Tipo de evento desconhecido: ${type}`);
  }

  // Se o processor lancar erro, ele sobe para o BullMQ, que decide se reenfileira (retry).
  const result = await processor(payload);

  // Sucesso: grava o resultado e status COMPLETED.
  await eventRepository.markCompleted(eventId, result);
  return result;
}

// Cria e configura o Worker do BullMQ. Chamado pelo processo worker.js.
function createEventWorker() {
  const worker = new Worker(QUEUE_NAME, handleJob, {
    connection,
    // Quantos jobs o worker processa em paralelo.
    concurrency: 5,
  });

  worker.on('completed', (job) => {
    logger.info('Job concluido', {
      jobId: job.id,
      type: job.data.type,
      attemptsMade: job.attemptsMade,
    });
  });

  worker.on('failed', async (job, err) => {
    if (!job) {
      logger.error('Job falhou sem referencia', { error: err.message });
      return;
    }

    const exhausted = job.attemptsMade >= (job.opts.attempts || 1);

    logger.warn('Job falhou', {
      jobId: job.id,
      type: job.data.type,
      attemptsMade: job.attemptsMade,
      maxAttempts: job.opts.attempts,
      willRetry: !exhausted,
      error: err.message,
    });

    // So marcamos FAILED no banco quando NAO ha mais tentativas. Entre retries,
    // o evento permanece como PROCESSING.
    if (exhausted) {
      try {
        await eventRepository.markFailed(job.data.eventId, err.message);
      } catch (dbErr) {
        logger.error('Falha ao marcar evento como FAILED no banco', {
          eventId: job.data.eventId,
          error: dbErr.message,
        });
      }
    }
  });

  worker.on('error', (err) => {
    logger.error('Erro no worker', { error: err.message });
  });

  return worker;
}

module.exports = { createEventWorker, handleJob, processors };
