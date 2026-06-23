// Configuracao do app Express (middlewares + rotas), SEM dar listen.
// Separar a criacao do app (app.js) do start do servidor (server.js) permite que
// os testes de integracao importem o app e facam requisicoes sem subir uma porta real.

const express = require('express');
const eventRoutes = require('./routes/eventRoutes');
const queueRoutes = require('./routes/queueRoutes');
const { errorHandler } = require('./middlewares/errorHandler');

function createApp() {
  const app = express();

  // Faz o parse de JSON no corpo das requisicoes (req.body).
  app.use(express.json());

  // Healthcheck simples para saber se a API esta de pe.
  app.get('/health', (req, res) => res.json({ status: 'ok' }));

  // Rotas de dominio.
  app.use('/events', eventRoutes);
  app.use('/queue', queueRoutes);

  // O errorHandler vem POR ULTIMO: ele so e acionado por next(err) das camadas acima.
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
