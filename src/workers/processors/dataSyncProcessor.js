// Processor de DATA_SYNC.
// Simula uma sincronizacao de dados: espera 1000ms e tem 20% de chance de FALHAR.
// A falha proposital existe para exercitar o mecanismo de retry do BullMQ:
// quando este processor lanca um erro, o BullMQ reenfileira o job e tenta de novo.

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function processDataSync(payload) {
  await delay(1000);

  // 20% de chance de falhar. Math.random() retorna [0, 1).
  if (Math.random() < 0.2) {
    throw new Error('Falha simulada na sincronizacao de dados (20% de chance)');
  }

  return {
    message: 'Dados sincronizados com sucesso (simulado)',
    syncedRecords: Math.floor(Math.random() * 500),
    source: payload.source || 'origem-desconhecida',
    syncedAt: new Date().toISOString(),
  };
}

module.exports = { processDataSync };
