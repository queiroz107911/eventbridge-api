# EventBridge API

API backend em **Node.js** para **recebimento e processamento assíncrono de eventos via filas**.

Você envia um evento por uma rota REST, ele é salvo no banco com status `PENDING` e enfileirado no Redis. Um **worker** rodando em background pega esse evento da fila, processa, e atualiza o status para `COMPLETED` ou `FAILED`. Se falhar, o sistema **tenta de novo automaticamente** com espera crescente entre as tentativas (backoff exponencial).

É o mesmo padrão que grandes sistemas usam para tarefas que não precisam (ou não podem) ser feitas na hora: enviar e-mail, gerar relatório, sincronizar dados, processar pagamento, etc.

> Stack: **Express · BullMQ · Redis · PostgreSQL · Zod · Jest**

---

## Índice

1. [O que problema isso resolve](#1-que-problema-isso-resolve)
2. [Como a arquitetura funciona (o fluxo completo)](#2-como-a-arquitetura-funciona-o-fluxo-completo)
3. [O que é processamento assíncrono](#3-o-que-é-processamento-assíncrono)
4. [O que é uma fila e como BullMQ + Redis funcionam aqui](#4-o-que-é-uma-fila-e-como-bullmq--redis-funcionam-aqui)
5. [O que é um worker (e por que não é uma rota HTTP)](#5-o-que-é-um-worker-e-por-que-não-é-uma-rota-http)
6. [Cada arquivo do projeto](#6-cada-arquivo-do-projeto)
7. [Como o retry e o backoff exponencial funcionam](#7-como-o-retry-e-o-backoff-exponencial-funcionam)
8. [A migration SQL explicada coluna por coluna](#8-a-migration-sql-explicada-coluna-por-coluna)
9. [Como rodar o projeto](#9-como-rodar-o-projeto)
10. [Como testar manualmente (curl)](#10-como-testar-manualmente-curl)
11. [Conceitos-chave em uma frase](#11-conceitos-chave-em-uma-frase)
12. [O que aprender depois](#12-o-que-aprender-depois)

---

## 1. Que problema isso resolve

Imagine que sua API recebe um pedido que demora 1,5 segundo para ser processado (gerar um relatório, por exemplo). Se você processar **na hora**, dentro da requisição HTTP, o cliente fica **esperando** esse 1,5s parado. Com 100 pedidos ao mesmo tempo, sua API trava.

A solução é **separar receber de processar**:

- **Receber** é rápido: valida, salva e responde "ok, recebi" (status `PENDING`).
- **Processar** acontece **depois**, em background, sem segurar o cliente.

Esse projeto implementa exatamente isso, com três tipos de evento simulados:

| Tipo | O que simula | Comportamento |
|---|---|---|
| `EMAIL_NOTIFICATION` | envio de e-mail | espera 500ms e retorna sucesso |
| `REPORT_GENERATION` | geração de relatório | espera 1500ms e retorna dados fictícios |
| `DATA_SYNC` | sincronização de dados | espera 1000ms e **falha 20% das vezes** (para exercitar o retry) |

---

## 2. Como a arquitetura funciona (o fluxo completo)

O sistema roda em **dois processos separados**:

- **Processo 1 — API HTTP** (`npm run dev`): recebe requisições e enfileira jobs.
- **Processo 2 — Worker** (`npm run worker`): consome a fila e processa os jobs.

Eles **não conversam diretamente**. A ponte entre eles é o **Redis** (a fila). É isso que permite escalar API e worker de forma independente.

```
                          PROCESSO 1: API HTTP (npm run dev)
   ┌─────────────────────────────────────────────────────────────────────┐
   │                                                                       │
   │  POST /events                                                         │
   │      │                                                                │
   │      ▼                                                                │
   │  [validateRequest]  valida o body com Zod (Zod schema)               │
   │      │                                                                │
   │      ▼                                                                │
   │  [eventController]  só recebe a requisição e delega                  │
   │      │                                                                │
   │      ▼                                                                │
   │  [eventService]     1) salva no banco (PENDING)                      │
   │      │              2) enfileira o job                               │
   │      ├──────────────► [eventRepository] ──► INSERT ──► PostgreSQL    │
   │      │                                                                │
   │      └──────────────► [queueService] ──► eventQueue.add() ──┐        │
   │                                                              │        │
   │  responde 201 { id, status: PENDING, ... } ◄────────────────┘        │
   └──────────────────────────────────────────────────────┬──────────────┘
                                                           │
                                                           ▼
                                                      ┌─────────┐
                                                      │  REDIS  │  (a fila "events")
                                                      └────┬────┘
                                                           │ o worker fica ouvindo
                          PROCESSO 2: WORKER (npm run worker)
   ┌───────────────────────────────────────────────────────┼──────────────┐
   │                                                         ▼              │
   │  [eventWorker]  pega o job da fila                                     │
   │      │                                                                 │
   │      ├──► marca PROCESSING + attempts+1 ──► PostgreSQL                 │
   │      │                                                                 │
   │      ├──► escolhe o processor pelo tipo do evento:                     │
   │      │       EMAIL_NOTIFICATION → emailProcessor                       │
   │      │       REPORT_GENERATION  → reportProcessor                      │
   │      │       DATA_SYNC          → dataSyncProcessor                    │
   │      │                                                                 │
   │      ├── sucesso ──► marca COMPLETED + grava result ──► PostgreSQL     │
   │      │                                                                 │
   │      └── erro ─────► BullMQ reenfileira (retry com backoff)            │
   │                      e só marca FAILED quando esgotam as tentativas    │
   └────────────────────────────────────────────────────────────────────────┘

   Em paralelo:  GET /events/:id  e  GET /events   leem o status no PostgreSQL
                 GET /queue/metrics                lê os contadores no Redis
```

**A regra de ouro das camadas** (separação de responsabilidades):

| Camada | Responsabilidade | O que NÃO faz |
|---|---|---|
| **Controller** | ler a requisição e devolver a resposta HTTP | regra de negócio, SQL, fila |
| **Service** | lógica de negócio, orquestra repositório + fila | falar HTTP ou SQL diretamente |
| **Repository** | queries SQL puras com `pg` | regra de negócio |
| **Worker / Processor** | consumir a fila e processar o job | falar HTTP |

---

## 3. O que é processamento assíncrono

**Síncrono** = "faço agora e você espera o resultado".
**Assíncrono** = "aceito seu pedido agora, faço depois, e você consulta o resultado quando quiser".

Analogia: numa lanchonete, o caixa não fica parado fritando seu hambúrguer enquanto a fila cresce. Ele **anota o pedido** (te dá uma senha) e a **cozinha** prepara em paralelo. Você acompanha pela senha.

Neste projeto:
- O **pedido** é o `POST /events`.
- A **senha** é o `id` (UUID) que a API te devolve.
- A **cozinha** é o worker.
- Consultar pela senha é o `GET /events/:id`.

Por que isso importa:
- **Resposta rápida** ao cliente (não espera o processamento).
- **Resiliência**: se o worker cair, os jobs continuam no Redis e são processados quando ele voltar.
- **Escala**: trabalho pesado não compete com o atendimento das requisições; você pode ter 1 API e N workers.

---

## 4. O que é uma fila e como BullMQ + Redis funcionam aqui

Uma **fila** é uma lista de tarefas a fazer, em ordem. Quem produz coloca tarefas no fim; quem consome retira do início. Cada tarefa é um **job**.

- **Redis** é um banco de dados em memória, muito rápido. Aqui ele guarda a fila (os jobs e seus estados).
- **BullMQ** é a biblioteca Node que implementa a fila **em cima** do Redis. Ela cuida de adicionar jobs, entregar para o worker, controlar tentativas, backoff e estados.

Há dois lados:

- **Produtor (`Queue`)** — em `src/config/queue.js`. É por ele que a API **adiciona** jobs (`eventQueue.add(...)`).
- **Consumidor (`Worker`)** — em `src/workers/eventWorker.js`. Ele fica **ouvindo** a fila e processa cada job.

O ponto crítico: **`Queue` e `Worker` precisam usar exatamente o mesmo nome de fila** para se enxergarem. Aqui o nome é `'events'`, definido em `queue.js` e reaproveitado no worker.

Um job passa por estes estados no BullMQ (visíveis em `GET /queue/metrics`):

| Estado | Significado |
|---|---|
| `waiting` | esperando um worker pegar |
| `active` | sendo processado agora |
| `completed` | terminou com sucesso |
| `failed` | esgotou todas as tentativas e desistiu |
| `delayed` | aguardando o tempo de backoff antes de um retry |

---

## 5. O que é um worker (e por que não é uma rota HTTP)

Uma **rota HTTP** só faz algo **quando alguém faz uma requisição**. Ela é reativa e tem que responder rápido.

Um **worker** é um processo que **roda continuamente em background**, sem ninguém chamando. Ele fica num laço: "tem job na fila? pega e processa. Não tem? espera". Ele não responde a ninguém via HTTP — só conversa com a fila e com o banco.

Por isso o worker roda como **processo separado** (`npm run worker`), em `src/worker.js`. Vantagens:
- O processamento pesado **não rouba CPU** do atendimento das requisições HTTP.
- Você pode subir **vários workers** para processar mais rápido, sem mexer na API.
- Se o worker cair, a API continua aceitando e enfileirando eventos.

---

## 6. Cada arquivo do projeto

### Raiz

| Arquivo | O que faz |
|---|---|
| `package.json` | dependências e scripts (`dev`, `worker`, `test`, `migrate`) |
| `docker-compose.yml` | sobe **PostgreSQL** (porta host `5433`) e **Redis** (porta `6379`). A aplicação roda fora do Docker e se conecta nessas portas |
| `.env.example` | modelo das variáveis de ambiente. Copie para `.env` |
| `.gitignore` | ignora `node_modules`, `.env`, `coverage`, e arquivos pessoais |

### `src/` — ponto de entrada

| Arquivo | O que faz | Por que é assim |
|---|---|---|
| `server.js` | sobe a API HTTP na porta configurada | é o **processo 1** |
| `worker.js` | sobe o worker e trata encerramento gracioso (SIGINT/SIGTERM) | é o **processo 2**, separado da API |
| `app.js` | cria o Express, registra middlewares e rotas, **mas não dá `listen`** | separar "criar o app" de "ligar o servidor" permite os testes importarem o app sem abrir porta |

### `src/config/` — conexões

| Arquivo | O que faz |
|---|---|
| `database.js` | cria o **pool** de conexões do PostgreSQL (`pg`) |
| `redis.js` | exporta a configuração de conexão do Redis usada pela fila e pelo worker |
| `queue.js` | cria a `Queue` do BullMQ (lado produtor) com as opções padrão de job: `attempts: 3` e backoff exponencial |

### `src/schemas/` — validação

| Arquivo | O que faz |
|---|---|
| `eventSchema.js` | schema **Zod** do body do `POST /events`: `type` tem que ser um dos 3 tipos válidos e `payload` é um objeto obrigatório. Exporta também `EVENT_TYPES`, reaproveitado pelo worker e pelos testes |

### `src/middlewares/` — interceptadores

| Arquivo | O que faz |
|---|---|
| `validateRequest.js` | fábrica de middleware: recebe um schema Zod e devolve um middleware que valida `req.body`. Se inválido, responde **400** com a lista de erros e **não** chama o controller |
| `errorHandler.js` | middleware global de erro (4 argumentos: `err, req, res, next`). Qualquer `next(err)` cai aqui, loga e responde um JSON de erro. Centraliza para não repetir `try/catch` em todo lugar |

### `src/routes/` — mapa de URLs

| Arquivo | O que faz |
|---|---|
| `eventRoutes.js` | `POST /events` (com validação), `GET /events`, `GET /events/:id` |
| `queueRoutes.js` | `GET /queue/metrics` |

### `src/controllers/` — camada HTTP

| Arquivo | O que faz |
|---|---|
| `eventController.js` | `createEvent`, `getEvent`, `listEvents`. Só leem a requisição, chamam o service e respondem. Erros vão para `next(err)` |
| `queueController.js` | `getMetrics`: pergunta ao BullMQ quantos jobs há em cada estado |

### `src/services/` — lógica de negócio

| Arquivo | O que faz |
|---|---|
| `eventService.js` | `createEvent` salva no banco (PENDING) **e depois** enfileira — nessa ordem, para não criar job órfão se o banco falhar. `listEvents` calcula `limit`/`offset` da paginação e devolve os metadados |
| `queueService.js` | `enqueueEvent`: isola o "como enfileirar". Usa `jobId: eventId` para o job da fila e o registro do banco terem o **mesmo id** (rastreável e evita duplicar o mesmo evento) |

### `src/repositories/` — a única camada que fala SQL

| Arquivo | O que faz |
|---|---|
| `eventRepository.js` | queries `pg` **parametrizadas** (`$1, $2...`, contra SQL Injection): `createEvent`, `findEventById`, `findEvents` (filtro + paginação), `countEvents`, `incrementAttempts` (→ PROCESSING), `markCompleted`, `markFailed` |

### `src/workers/` — consumo da fila

| Arquivo | O que faz |
|---|---|
| `eventWorker.js` | cria o `Worker` do BullMQ (concorrência 5). `handleJob` é exportada separada para ser testada sem subir Redis. Marca PROCESSING no início, escolhe o processor pelo tipo, marca COMPLETED em sucesso. Os listeners `completed`/`failed` logam e **só marcam FAILED no banco quando todas as tentativas se esgotam** |
| `processors/emailProcessor.js` | espera 500ms e retorna sucesso |
| `processors/reportProcessor.js` | espera 1500ms e retorna dados fictícios |
| `processors/dataSyncProcessor.js` | espera 1000ms e **falha 20% das vezes** (`Math.random() < 0.2`) para exercitar o retry |

### `src/migrations/`

| Arquivo | O que faz |
|---|---|
| `create_events.sql` | cria a tabela `events` (idempotente: `IF NOT EXISTS`) e dois índices (`status` e `created_at`) |

### `tests/`

| Arquivo | O que testa |
|---|---|
| `unit/eventService.test.js` | a lógica do service isoladamente (com mocks) |
| `unit/processors.test.js` | cada processor isolado |
| `integration/events.test.js` | o fluxo das rotas de evento ponta a ponta |
| `integration/queue.test.js` | as métricas da fila |

---

## 7. Como o retry e o backoff exponencial funcionam

A configuração vive em `src/config/queue.js`:

```js
defaultJobOptions: {
  attempts: 3,                                  // tenta até 3 vezes
  backoff: { type: 'exponential', delay: 1000 } // 1s, 2s, 4s entre tentativas
}
```

O que acontece quando um processor lança um erro (ex.: o `DATA_SYNC` na sua chance de 20%):

1. O erro **sobe** do processor para o BullMQ.
2. O BullMQ vê que ainda há tentativas restantes → coloca o job em `delayed` e **espera o backoff**.
3. **Backoff exponencial** significa que a espera **dobra** a cada tentativa: depois da 1ª falha espera **1s**, depois da 2ª espera **2s**, depois da 3ª esperaria **4s**. Isso evita martelar um serviço que pode estar temporariamente fora.
4. Quando o tempo passa, o job volta para `waiting` e o worker tenta de novo.
5. **Enquanto há tentativas**, o evento permanece como `PROCESSING` no banco.
6. **Só quando esgotam as 3 tentativas** o listener `failed` marca o evento como `FAILED` e grava a `error_message`.

No banco, a coluna `attempts` é incrementada **a cada tentativa** (em `incrementAttempts`), então você consegue ver quantas vezes o sistema tentou.

> Detalhe: o `attempts: 3` do BullMQ (tentativas na fila) e o `max_attempts` da tabela (default 3) são contadores paralelos — um vive no Redis, o outro no banco para você consultar.

---

## 8. A migration SQL explicada coluna por coluna

```sql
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
```

| Coluna | Tipo | Por que esse tipo |
|---|---|---|
| `id` | `UUID` | identificador global único, **não sequencial** (não expõe quantos eventos existem e não colide entre serviços). `gen_random_uuid()` gera no próprio banco |
| `type` | `VARCHAR(50)` | string curta com o tipo do evento. 50 é folga suficiente |
| `payload` | `JSONB` | dados do evento em JSON. **JSONB** (binário) é indexável e consultável, diferente de `TEXT` |
| `status` | `VARCHAR(20)` | `PENDING` → `PROCESSING` → `COMPLETED`/`FAILED`. Começa `PENDING` por default |
| `attempts` | `INTEGER` | quantas vezes já se tentou processar. Começa em 0 |
| `max_attempts` | `INTEGER` | teto de tentativas (default 3), para consulta/auditoria |
| `result` | `JSONB` | o que o processor devolveu em caso de sucesso. Nulo até completar |
| `error_message` | `TEXT` | a mensagem do erro quando `FAILED`. `TEXT` porque não tem limite previsível |
| `created_at` | `TIMESTAMP` | quando o evento foi criado |
| `updated_at` | `TIMESTAMP` | atualizado a cada mudança de status |

A migration também cria a extensão `pgcrypto` (garante `gen_random_uuid()` em qualquer versão) e dois índices: um em `status` (acelera `GET /events?status=...`) e um em `created_at DESC` (acelera a ordenação da listagem). Tudo com `IF NOT EXISTS` → rodar a migration duas vezes não quebra nada (**idempotente**).

---

## 9. Como rodar o projeto

**Pré-requisitos:** Node.js 20, Docker e Docker Compose.

```bash
# 1. Instalar dependências
npm install

# 2. Criar o .env a partir do exemplo
cp .env.example .env

# 3. Subir PostgreSQL e Redis (Docker)
docker-compose up -d

# 4. Rodar a migration (cria a tabela events)
npm run migrate
#   precisa do psql instalado e do DATABASE_URL no ambiente. Alternativa sem psql local:
#   docker exec -i eventbridge_postgres psql -U postgres -d eventbridge < src/migrations/create_events.sql

# 5. Subir a API (processo 1) — deixe rodando neste terminal
npm run dev

# 6. Em OUTRO terminal, subir o worker (processo 2)
npm run worker

# Rodar os testes
npm test
```

> A API sobe em `http://localhost:3000`. O PostgreSQL é exposto no host na porta **5433** (mapeada para a 5432 do container) e o Redis na **6379**.

---

## 10. Como testar manualmente (curl)

**Criar um evento de e-mail:**
```bash
curl -X POST http://localhost:3000/events \
  -H "Content-Type: application/json" \
  -d '{"type":"EMAIL_NOTIFICATION","payload":{"to":"joao@example.com","subject":"Oi"}}'
```

**Criar um relatório:**
```bash
curl -X POST http://localhost:3000/events \
  -H "Content-Type: application/json" \
  -d '{"type":"REPORT_GENERATION","payload":{"reportId":42}}'
```

**Criar um data sync (pode falhar e dar retry):**
```bash
curl -X POST http://localhost:3000/events \
  -H "Content-Type: application/json" \
  -d '{"type":"DATA_SYNC","payload":{"source":"crm"}}'
```

**Consultar um evento pelo id** (use o `id` devolvido no POST):
```bash
curl http://localhost:3000/events/COLE_O_ID_AQUI
```

**Listar eventos (com filtro e paginação):**
```bash
curl "http://localhost:3000/events?status=COMPLETED&page=1&pageSize=10"
```

**Métricas da fila:**
```bash
curl http://localhost:3000/queue/metrics
```

**Validação falhando (tipo inválido → 400):**
```bash
curl -X POST http://localhost:3000/events \
  -H "Content-Type: application/json" \
  -d '{"type":"FOO","payload":{}}'
```

**Healthcheck:**
```bash
curl http://localhost:3000/health
```

---

## 11. Conceitos-chave em uma frase

| Conceito | Em uma frase |
|---|---|
| **Processamento assíncrono** | aceitar o pedido agora e processar depois, sem segurar o cliente |
| **Fila** | uma lista de tarefas (jobs) a fazer, em ordem |
| **BullMQ** | biblioteca Node que implementa filas e workers em cima do Redis |
| **Redis** | banco em memória, rápido, que aqui guarda a fila |
| **Worker** | processo que roda em background consumindo a fila |
| **Job** | uma tarefa individual dentro da fila |
| **Retry / backoff exponencial** | tentar de novo quando falha, esperando cada vez mais entre as tentativas |
| **Zod** | biblioteca que valida o formato dos dados de entrada |
| **UUID** | identificador único global, não sequencial |
| **JSONB** | tipo do PostgreSQL para guardar JSON de forma binária, indexável |
| **Pool de conexões** | conjunto reutilizável de conexões com o banco, em vez de abrir uma a cada query |

---

## 12. O que aprender depois

- **Dead-letter queue**: o que fazer com jobs que falharam de vez (`FAILED`) — reprocessar manualmente, alertar, arquivar.
- **Idempotência**: garantir que processar o mesmo evento duas vezes não cause efeito duplicado (importante quando há retry).
- **Observabilidade**: além do `console.log` estruturado, integrar métricas (Prometheus) e dashboards (Bull Board para visualizar a fila).
- **Graceful shutdown completo**: encerrar a API e o worker sem perder jobs em andamento.
- **Migrations versionadas**: trocar o `.sql` solto por uma ferramenta (node-pg-migrate, Knex) que controla histórico de mudanças do schema.
- **Containerizar a aplicação**: hoje só o Postgres e o Redis estão no Docker; o próximo passo é colocar a API e o worker em containers também.
- **Escalar workers**: rodar múltiplas instâncias do worker e entender concorrência e ordem de processamento.

---

*Projeto de portfólio — primeiro projeto real em Node.js, focado em entender filas, workers e processamento assíncrono de ponta a ponta.*
