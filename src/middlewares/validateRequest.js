// Middleware de validacao com Zod.
// E uma "fabrica de middleware": recebe um schema e devolve o middleware que valida
// o req.body contra ele. Se invalido, responde 400 com a lista de erros e NAO chama next().

function validateRequest(schema) {
  return (req, res, next) => {
    // safeParse nao lanca excecao: devolve { success, data } ou { success, error }.
    const result = schema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        error: 'Validacao falhou',
        details: result.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    // Substitui o body pelo dado ja validado/normalizado pelo Zod.
    req.body = result.data;
    next();
  };
}

module.exports = { validateRequest };
