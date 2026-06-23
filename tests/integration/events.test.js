// Testes de INTEGRACAO das rotas de eventos.
// Diferente dos unitarios, estes batem no app Express REAL via Supertest e dependem
// de Postgres + Redis de pe (docker-compose up + npm run migrate).
//
// Para que `npm test` nao quebre quando a infra nao esta rodando, fazemos um check
// de conectividade no beforeAll e, se estiver fora, pulamos os testes com um aviso.

const request = require('supertest');
const { createApp } = require('../../src/app');
const { pool } = require('../../src/config/database');
const { eventQueue } = require('../../src/config/queue');

const app = createApp();

// Tenta conectar no Postgres com um timeout curto. Retorna true/false.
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

let servicesUp = false;

beforeAll(async () => {
  servicesUp = await databaseIsUp();
  if (!servicesUp) {
    console.warn(
      '[integration] Postgres/Redis indisponiveis -> pulando testes de integracao. ' +
        'Rode: docker-compose up -d && npm run migrate'
    );
    return;
  }
  // Limpa a tabela para um estado previsivel.
  await pool.query('TRUNCATE TABLE events');
});

afterAll(async () => {
  // Fecha conexoes para o Jest nao reclamar de "open handles".
  try {
    await eventQueue.close();
  } catch {}
  try {
    await pool.end();
  } catch {}
});

describe('POST /events', () => {
  test('cria um evento valido com status PENDING e retorna 201', async () => {
    if (!servicesUp) return;
    const res = await request(app)
      .post('/events')
      .send({ type: 'EMAIL_NOTIFICATION', payload: { to: 'a@b.com' } });

    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.status).toBe('PENDING');
    expect(res.body.type).toBe('EMAIL_NOTIFICATION');
  });

  test('rejeita tipo invalido com 400', async () => {
    if (!servicesUp) return;
    const res = await request(app)
      .post('/events')
      .send({ type: 'TIPO_INEXISTENTE', payload: {} });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Validacao/);
  });

  test('rejeita payload ausente com 400', async () => {
    if (!servicesUp) return;
    const res = await request(app)
      .post('/events')
      .send({ type: 'DATA_SYNC' });

    expect(res.status).toBe(400);
  });
});

describe('GET /events/:id', () => {
  test('retorna o evento recem-criado', async () => {
    if (!servicesUp) return;
    const created = await request(app)
      .post('/events')
      .send({ type: 'REPORT_GENERATION', payload: { format: 'pdf' } });

    const res = await request(app).get(`/events/${created.body.id}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(created.body.id);
  });

  test('retorna 404 para id inexistente', async () => {
    if (!servicesUp) return;
    const res = await request(app).get(
      '/events/00000000-0000-0000-0000-000000000000'
    );
    expect(res.status).toBe(404);
  });
});

describe('GET /events', () => {
  test('lista eventos com metadados de paginacao', async () => {
    if (!servicesUp) return;
    const res = await request(app).get('/events?page=1&pageSize=5');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.items)).toBe(true);
    expect(res.body.pagination).toHaveProperty('total');
    expect(res.body.pagination.page).toBe(1);
  });
});
