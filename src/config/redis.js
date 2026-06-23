// Configuracao da conexao com o Redis.
// O BullMQ usa o Redis como "broker" das filas (onde os jobs ficam guardados
// ate um worker pegar). Aqui exportamos apenas o objeto de conexao; quem cria
// a fila (queue.js) e o worker (eventWorker.js) reaproveitam este mesmo objeto.

require('dotenv').config();

const connection = {
  host: process.env.REDIS_HOST || 'localhost',
  port: Number(process.env.REDIS_PORT) || 6379,
};

module.exports = { connection };
