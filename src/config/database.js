// Conexao com o PostgreSQL usando node-postgres (pg).
// Usamos um Pool: um conjunto de conexoes reutilizaveis, em vez de abrir/fechar
// uma conexao por query. Isso e o padrao de mercado para APIs.

require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// Log de erro caso uma conexao ociosa do pool quebre (ex.: banco reiniciou).
pool.on('error', (err) => {
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'ERROR',
      message: 'Erro inesperado em conexao ociosa do pool do PostgreSQL',
      error: err.message,
    })
  );
});

module.exports = { pool };
