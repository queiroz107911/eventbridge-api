// Testes UNITARIOS dos processors.
// Sao puros: nao dependem de Redis, Postgres nem internet. Por isso rodam sempre,
// mesmo sem docker. Testamos sucesso e, no DATA_SYNC, controlamos o acaso com mock de Math.random.

const { processEmail } = require('../../src/workers/processors/emailProcessor');
const { processReport } = require('../../src/workers/processors/reportProcessor');
const { processDataSync } = require('../../src/workers/processors/dataSyncProcessor');

describe('processors', () => {
  test('processEmail retorna sucesso com o destinatario do payload', async () => {
    const result = await processEmail({ to: 'cliente@empresa.com' });
    expect(result.to).toBe('cliente@empresa.com');
    expect(result.message).toMatch(/sucesso/i);
    expect(result.sentAt).toBeDefined();
  });

  test('processReport retorna um reportId no formato esperado', async () => {
    const result = await processReport({ format: 'csv' });
    expect(result.reportId).toMatch(/^RPT-/);
    expect(result.format).toBe('csv');
    expect(typeof result.rows).toBe('number');
  });

  test('processDataSync tem SUCESSO quando o sorteio fica acima de 0.2', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.99);
    const result = await processDataSync({ source: 'crm' });
    expect(result.message).toMatch(/sucesso/i);
    expect(result.source).toBe('crm');
    Math.random.mockRestore();
  });

  test('processDataSync FALHA quando o sorteio fica abaixo de 0.2', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.01);
    await expect(processDataSync({})).rejects.toThrow(/Falha simulada/);
    Math.random.mockRestore();
  });
});
