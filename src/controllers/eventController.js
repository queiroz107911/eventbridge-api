// Controller de eventos: a camada HTTP.
// Responsabilidade UNICA: ler a requisicao, chamar o service e devolver a resposta.
// Nada de SQL, nada de fila, nada de regra de negocio aqui.
// Erros sao repassados ao errorHandler global via next(err).

const eventService = require('../services/eventService');

async function createEvent(req, res, next) {
  try {
    // req.body ja foi validado pelo middleware validateRequest antes de chegar aqui.
    const event = await eventService.createEvent(req.body);
    res.status(201).json(event);
  } catch (err) {
    next(err);
  }
}

async function getEvent(req, res, next) {
  try {
    const event = await eventService.getEventById(req.params.id);
    if (!event) {
      return res.status(404).json({ error: 'Evento nao encontrado' });
    }
    res.json(event);
  } catch (err) {
    next(err);
  }
}

async function listEvents(req, res, next) {
  try {
    const { status, page, pageSize } = req.query;
    const result = await eventService.listEvents({
      status,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 10,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = { createEvent, getEvent, listEvents };
