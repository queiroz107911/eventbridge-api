// Processor de EMAIL_NOTIFICATION.
// Simula o envio de um e-mail: espera 500ms e devolve um resultado de sucesso.
// Em um sistema real, aqui entraria a chamada a um provedor (SendGrid, SES, etc.).

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function processEmail(payload) {
  await delay(500);
  return {
    message: 'E-mail enviado com sucesso (simulado)',
    to: payload.to || 'destinatario-desconhecido',
    sentAt: new Date().toISOString(),
  };
}

module.exports = { processEmail };
