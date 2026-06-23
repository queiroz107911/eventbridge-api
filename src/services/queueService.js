// Service de fila: isola o "como enfileirar" do resto do codigo.
// Se um dia trocarmos BullMQ por outra tecnologia, so este arquivo muda.

const { eventQueue } = require('../config/queue');

// Adiciona um job na fila de eventos.
// - 1o argumento (type): nome do job. Usamos o tipo do evento para facilitar leitura/metricas.
// - 2o argumento (data): o que o worker vai receber para processar.
// - 3o argumento (opts): jobId = id do evento. Assim o job da fila e o registro do banco
//   tem o MESMO identificador, o que facilita rastrear e evita duplicar o mesmo evento.
async function enqueueEvent({ eventId, type, payload }) {
  const job = await eventQueue.add(
    type,
    { eventId, type, payload },
    { jobId: eventId }
  );
  return job;
}

module.exports = { enqueueEvent };
