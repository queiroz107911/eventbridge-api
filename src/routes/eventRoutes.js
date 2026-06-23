// Rotas de eventos. Aqui apenas conectamos URL + metodo HTTP -> middleware/controller.
// O 'router' e montado em /events no app.js, entao '/' aqui = '/events' de fato.

const { Router } = require('express');
const {
  createEvent,
  getEvent,
  listEvents,
} = require('../controllers/eventController');
const { validateRequest } = require('../middlewares/validateRequest');
const { eventSchema } = require('../schemas/eventSchema');

const router = Router();

// POST /events  -> valida o body com Zod ANTES de chamar o controller.
router.post('/', validateRequest(eventSchema), createEvent);

// GET /events        -> lista com filtro/paginacao
router.get('/', listEvents);

// GET /events/:id    -> consulta um evento especifico
router.get('/:id', getEvent);

module.exports = router;
