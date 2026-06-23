// Testes de INTEGRACAO da fila / fluxo assincrono completo.
// Verifica o endpoint de metricas e, principalmente, que um evento enfileirado e
// efetivamente PROCESSADO pelo worker e chega a COMPLETED no banco.
//
// Como precisa de Redis + Postgres + um worker rodando, este teste sobe o worker
// dentro do proprio processo de teste (createEventWorker) e espera o evento concluir.

const request = require('supertest');
const { createApp } = require('../../src/app');
const { pool } = require('../../src/config/database');
const { eventQueue } = require('../../src/config/queue');
const { createEventWorker } = require('../../src/workers/eventWorker');

const app = createApp();

async function databaseIsUp() {
  try {
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
    ]);
    return true;
  } catch {
    return false;
  }
}

// Helper: faz polling no banco ate o evento sair de PENDING/PROCESSING ou estourar o tempo.
async function waitForFinalStatus(id, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { rows } = await pool.query('SELECT status FROM events WHERE id = $1', [id]);
    const status = rows[0]?.status;
    if (status === 'COMPLETED' || status === 'FAILED') return status;
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
}

let servicesUp = false;
let worker;

beforeAll(async () => {
  servicesUp = await databaseIsUp();
  if (!servicesUp) {
    console.warn(
      '[integration] Postgres/Redis indisponiveis -> pulando testes de fila. ' +
        'Rode: docker-compose up -d && npm run migrate'
    );
    return;
  }
  await pool.query('TRUNCATE TABLE events');
  // Sobe um worker dentro do teste para consumir a fila.
  worker = createEventWorker();
});

afterAll(async () => {
  try {
    if (worker) await worker.close();
  } catch {}
  try {
    await eventQueue.close();
  } catch {}
  try {
    await pool.end();
  } catch {}
});

describe('GET /queue/metrics', () => {
  test('retorna contadores por estado', async () => {
    if (!servicesUp) return;
    const res = await request(app).get('/queue/metrics');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('waiting');
    expect(res.body).toHaveProperty('active');
    expect(res.body).toHaveProperty('completed');
    expect(res.body).toHaveProperty('failed');
  });
});

describe('Fluxo assincrono completo', () => {
  test('um EMAIL_NOTIFICATION enfileirado e processado ate COMPLETED', async () => {
    if (!servicesUp) return;
    const created = await request(app)
      .post('/events')
      .send({ type: 'EMAIL_NOTIFICATION', payload: { to: 'fim-a-fim@b.com' } });

    expect(created.status).toBe(201);

    const finalStatus = await waitForFinalStatus(created.body.id);
    expect(finalStatus).toBe('COMPLETED');

    const { rows } = await pool.query('SELECT * FROM events WHERE id = $1', [
      created.body.id,
    ]);
    expect(rows[0].result).not.toBeNull();
    expect(rows[0].attempts).toBeGreaterThanOrEqual(1);
  }, 15000);
});
