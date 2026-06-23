// Schema de validacao do corpo (body) do POST /events, usando Zod.
// Validar ANTES de tocar no banco ou na fila evita lixo entrando no sistema.

const { z } = require('zod');

// Os unicos tipos de evento que o sistema sabe processar.
// Exportamos para reaproveitar no worker (mapa de processadores) e nos testes.
const EVENT_TYPES = ['EMAIL_NOTIFICATION', 'REPORT_GENERATION', 'DATA_SYNC'];

const eventSchema = z.object({
  // z.enum garante que 'type' seja exatamente um dos valores acima; qualquer outro = erro 400.
  type: z.enum(EVENT_TYPES),
  // payload e um objeto livre (chaves string, valores quaisquer), mas obrigatorio.
  payload: z.record(z.any()),
});

module.exports = { eventSchema, EVENT_TYPES };
