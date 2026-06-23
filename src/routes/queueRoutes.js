// Rotas da fila. Montado em /queue no app.js, entao '/metrics' aqui = '/queue/metrics'.

const { Router } = require('express');
const { getMetrics } = require('../controllers/queueController');

const router = Router();

// GET /queue/metrics -> contadores de jobs por estado
router.get('/metrics', getMetrics);

module.exports = router;
