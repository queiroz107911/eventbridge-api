// Testes UNITARIOS do eventService.
// Mockamos o repository e o queueService com FACTORIES (segundo argumento do jest.mock).
// Isso evita carregar os modulos reais -- e portanto evita abrir conexao com Postgres/Redis.
// Testamos a LOGICA de orquestracao do service, isolada da infraestrutura.

jest.mock('../../src/repositories/eventRepository', () => ({
  createEvent: jest.fn(),
  findEventById: jest.fn(),
  findEvents: jest.fn(),
  countEvents: jest.fn(),
}));

jest.mock('../../src/services/queueService', () => ({
  enqueueEvent: jest.fn(),
}));

const eventRepository = require('../../src/repositories/eventRepository');
const { enqueueEvent } = require('../../src/services/queueService');
const eventService = require('../../src/services/eventService');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('eventService.createEvent', () => {
  test('persiste o evento e depois enfileira, devolvendo o evento criado', async () => {
    const fakeEvent = {
      id: 'uuid-1',
      type: 'EMAIL_NOTIFICATION',
      payload: { to: 'a@b.com' },
      status: 'PENDING',
    };
    eventRepository.createEvent.mockResolvedValue(fakeEvent);
    enqueueEvent.mockResolvedValue({ id: 'uuid-1' });

    const input = { type: 'EMAIL_NOTIFICATION', payload: { to: 'a@b.com' } };
    const result = await eventService.createEvent(input);

    expect(eventRepository.createEvent).toHaveBeenCalledWith(input);
    expect(enqueueEvent).toHaveBeenCalledWith({
      eventId: 'uuid-1',
      type: 'EMAIL_NOTIFICATION',
      payload: { to: 'a@b.com' },
    });
    expect(result).toEqual(fakeEvent);
  });

  test('nao enfileira se a persistencia no banco falhar', async () => {
    eventRepository.createEvent.mockRejectedValue(new Error('db down'));

    await expect(
      eventService.createEvent({ type: 'DATA_SYNC', payload: {} })
    ).rejects.toThrow('db down');

    expect(enqueueEvent).not.toHaveBeenCalled();
  });
});

describe('eventService.listEvents', () => {
  test('calcula limit/offset e devolve metadados de paginacao', async () => {
    eventRepository.findEvents.mockResolvedValue([{ id: '1' }, { id: '2' }]);
    eventRepository.countEvents.mockResolvedValue(25);

    const result = await eventService.listEvents({ status: 'PENDING', page: 2, pageSize: 10 });

    // page 2, pageSize 10 -> offset 10
    expect(eventRepository.findEvents).toHaveBeenCalledWith({
      status: 'PENDING',
      limit: 10,
      offset: 10,
    });
    expect(result.pagination).toEqual({
      page: 2,
      pageSize: 10,
      total: 25,
      totalPages: 3,
    });
    expect(result.items).toHaveLength(2);
  });
});
