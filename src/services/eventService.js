// Service de eventos: onde mora a LOGICA DE NEGOCIO.
// Ele orquestra repository (banco) + queueService (fila). O controller nao sabe
// que existe banco ou fila; ele so chama estas funcoes.

const eventRepository = require('../repositories/eventRepository');
const { enqueueEvent } = require('./queueService');

// Fluxo de criacao de um evento:
//   1. Persiste no banco com status PENDING (fonte da verdade).
//   2. Enfileira para processamento assincrono.
// A ordem importa: gravamos PRIMEIRO no banco. Se enfileirar antes e o banco falhar,
// teriamos um job orfao apontando para um evento que nao existe.
async function createEvent({ type, payload }) {
  const event = await eventRepository.createEvent({ type, payload });

  await enqueueEvent({
    eventId: event.id,
    type: event.type,
    payload: event.payload,
  });

  return event;
}

// Busca um evento por id (inclui status atual, tentativas, resultado e erro).
async function getEventById(id) {
  return eventRepository.findEventById(id);
}

// Lista eventos com filtro por status e paginacao.
// Calcula limit/offset a partir de page/pageSize e devolve junto os metadados de paginacao.
async function listEvents({ status, page = 1, pageSize = 10 }) {
  const limit = pageSize;
  const offset = (page - 1) * pageSize;

  const [items, total] = await Promise.all([
    eventRepository.findEvents({ status, limit, offset }),
    eventRepository.countEvents({ status }),
  ]);

  return {
    items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize) || 0,
    },
  };
}

module.exports = { createEvent, getEventById, listEvents };
