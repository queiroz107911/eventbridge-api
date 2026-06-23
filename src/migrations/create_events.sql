-- Migration: cria a tabela de eventos.
-- Rodar com:  npm run migrate   (que chama: psql $DATABASE_URL -f src/migrations/create_events.sql)

-- gen_random_uuid() ja e nativo do PostgreSQL 13+. A extensao abaixo garante a funcao
-- em versoes/instalacoes onde ela ainda vem do pgcrypto. IF NOT EXISTS = idempotente.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS events (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type          VARCHAR(50)  NOT NULL,
    payload       JSONB        NOT NULL,
    status        VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
    attempts      INTEGER      NOT NULL DEFAULT 0,
    max_attempts  INTEGER      NOT NULL DEFAULT 3,
    result        JSONB,
    error_message TEXT,
    created_at    TIMESTAMP    DEFAULT NOW(),
    updated_at    TIMESTAMP    DEFAULT NOW()
);

-- Indice para acelerar a listagem filtrada por status (GET /events?status=...)
-- e a ordenacao por data de criacao.
CREATE INDEX IF NOT EXISTS idx_events_status     ON events (status);
CREATE INDEX IF NOT EXISTS idx_events_created_at ON events (created_at DESC);
