// Processor de REPORT_GENERATION.
// Simula a geracao de um relatorio: espera 1500ms (trabalho mais pesado) e
// devolve dados ficticios. Sempre tem sucesso.

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function processReport(payload) {
  await delay(1500);
  return {
    message: 'Relatorio gerado com sucesso (simulado)',
    reportId: `RPT-${Date.now()}`,
    rows: Math.floor(Math.random() * 1000),
    format: payload.format || 'pdf',
    generatedAt: new Date().toISOString(),
  };
}

module.exports = { processReport };
