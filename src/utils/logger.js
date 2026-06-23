// Logger estruturado simples.
// Em vez de console.log("texto solto"), emitimos um JSON com timestamp + level + message.
// Isso e o que ferramentas de observabilidade (Datadog, CloudWatch, etc.) esperam:
// logs em formato estruturado sao pesquisaveis e filtraveis por campo.
//
// Obs.: este arquivo (src/utils/logger.js) e um acrescimo a estrutura sugerida no
// CLAUDE.md. Foi criado para evitar repetir o mesmo JSON.stringify em todo lugar
// (DRY: Don't Repeat Yourself) e centralizar o formato de log num lugar so.

function log(level, message, meta = {}) {
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      message,
      ...meta,
    })
  );
}

module.exports = {
  info: (message, meta) => log('INFO', message, meta),
  warn: (message, meta) => log('WARN', message, meta),
  error: (message, meta) => log('ERROR', message, meta),
};
