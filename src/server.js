// Ponto de entrada da API HTTP (processo 1).
// Sobe o Express na porta configurada. Roda com: npm run dev

require('dotenv').config();
const { createApp } = require('./app');
const logger = require('./utils/logger');

const PORT = process.env.PORT || 3000;
const app = createApp();

app.listen(PORT, () => {
  logger.info('Servidor HTTP iniciado', { port: PORT });
});
