// Controller da fila: expoe metricas do BullMQ.
// getJobCounts pergunta ao Redis quantos jobs existem em cada estado.

const { eventQueue } = require('../config/queue');

async function getMetrics(req, res, next) {
  try {
    const counts = await eventQueue.getJobCounts(
      'waiting',   // jobs esperando um worker pegar
      'active',    // jobs sendo processados agora
      'completed', // jobs que terminaram com sucesso
      'failed',    // jobs que esgotaram as tentativas
      'delayed'    // jobs aguardando o backoff antes de um retry
    );
    res.json(counts);
  } catch (err) {
    next(err);
  }
}

module.exports = { getMetrics };
