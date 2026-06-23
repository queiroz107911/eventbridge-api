// Middleware global de tratamento de erros.
// No Express, um middleware de erro tem 4 argumentos (err, req, res, next) -- e a
// assinatura que o Express usa para reconhece-lo. Qualquer next(err) nos controllers
// cai aqui. Centralizar o tratamento evita repetir try/catch que respondem 500 em todo lugar.

const logger = require('../utils/logger');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  logger.error('Erro nao tratado na requisicao', {
    method: req.method,
    path: req.originalUrl,
    error: err.message,
    stack: err.stack,
  });

  res.status(err.status || 500).json({
    error: err.publicMessage || 'Erro interno do servidor',
  });
}

module.exports = { errorHandler };
