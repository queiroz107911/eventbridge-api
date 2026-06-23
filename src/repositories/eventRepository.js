// Repository: a UNICA camada que fala SQL diretamente com o PostgreSQL.
// Regra: nada de logica de negocio aqui. So entra dado, sai dado.
// Usamos queries parametrizadas ($1, $2, ...) para evitar SQL Injection.

const { pool } = require('../config/database');

// Cria um evento ja com status PENDING.
// O pg serializa objetos JS para JSONB automaticamente, entao 'payload' pode ser um objeto.
async function createEvent({ type, payload, maxAttempts = 3 }) {
  const query = `
    INSERT INTO events (type, payload, status, max_attempts)
    VALUES ($1, $2, 'PENDING', $3)
    RETURNING *;
  `;
  const values = [type, payload, maxAttempts];
  const { rows } = await pool.query(query, values);
  return rows[0];
}

// Busca um evento pelo id. Retorna null se nao existir.
async function findEventById(id) {
  const { rows } = await pool.query('SELECT * FROM events WHERE id = $1', [id]);
  return rows[0] || null;
}

// Lista eventos com filtro opcional por status e paginacao (LIMIT/OFFSET).
// Monta o WHERE dinamicamente para reaproveitar a mesma funcao com ou sem filtro.
async function findEvents({ status, limit, offset }) {
  const values = [];
  let where = '';
  let idx = 1;

  if (status) {
    where = `WHERE status = $${idx++}`;
    values.push(status);
  }

  const limitPlaceholder = `$${idx++}`;
  const offsetPlaceholder = `$${idx++}`;
  values.push(limit, offset);

  const query = `
    SELECT *
      FROM events
      ${where}
     ORDER BY created_at DESC
     LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder};
  `;

  const { rows } = await pool.query(query, values);
  return rows;
}

// Conta o total de eventos (com o mesmo filtro), para calcular o total de paginas.
async function countEvents({ status }) {
  const values = [];
  let where = '';
  if (status) {
    where = 'WHERE status = $1';
    values.push(status);
  }
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS total FROM events ${where};`,
    values
  );
  return rows[0].total;
}

// Marca o evento como PROCESSING e incrementa o contador de tentativas.
// Chamado pelo worker no inicio de cada tentativa de processamento.
async function incrementAttempts(id) {
  const { rows } = await pool.query(
    `UPDATE events
        SET attempts    = attempts + 1,
            status      = 'PROCESSING',
            updated_at  = NOW()
      WHERE id = $1
      RETURNING *;`,
    [id]
  );
  return rows[0];
}

// Marca o evento como COMPLETED e grava o resultado do processamento.
async function markCompleted(id, result) {
  const { rows } = await pool.query(
    `UPDATE events
        SET status        = 'COMPLETED',
            result        = $2,
            error_message = NULL,
            updated_at    = NOW()
      WHERE id = $1
      RETURNING *;`,
    [id, result]
  );
  return rows[0];
}

// Marca o evento como FAILED e guarda a mensagem de erro.
// So e chamado quando TODAS as tentativas do BullMQ se esgotaram.
async function markFailed(id, errorMessage) {
  const { rows } = await pool.query(
    `UPDATE events
        SET status        = 'FAILED',
            error_message = $2,
            updated_at    = NOW()
      WHERE id = $1
      RETURNING *;`,
    [id, errorMessage]
  );
  return rows[0];
}

module.exports = {
  createEvent,
  findEventById,
  findEvents,
  countEvents,
  incrementAttempts,
  markCompleted,
  markFailed,
};
