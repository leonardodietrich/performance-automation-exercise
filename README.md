# Desafio de performance: e-commerce com k6

Projeto de estudo para a [API E-commerce Performance Lab](https://github.com/tiagotaq/ecommerce_performance_lab_api). Os dois testes são independentes e executados em sequência, para que uma carga não contamine a medição da outra. A carga é um exemplo aprovado para este exercício, não uma estimativa de produção.

## Pré-requisitos e execução

- Node.js 20.6 ou superior para carregar o `.env` e executar os testes; npm para a API.
- [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/), com dashboard integrado. A validação abaixo usou k6 **v2.4.0**.
- Execute apenas em ambiente de teste autorizado. O exemplo abaixo usa uma API local e modifica seus dados em memória.

Em um terminal PowerShell, clone e inicie a API:

```powershell
git clone https://github.com/tiagotaq/ecommerce_performance_lab_api.git ..\ecommerce_performance_lab_api
Push-Location ..\ecommerce_performance_lab_api
npm ci
npm start
```

Em outro terminal, na raiz deste projeto, crie o arquivo de configuração na primeira execução:

```powershell
Copy-Item .env.example .env
```

Edite `.env` conforme o ambiente autorizado e execute os cenários em sequência:

```powershell
node --env-file=.env .\run.cjs todos
```

O Node carrega o arquivo e o inicializador passa as variáveis ao k6. `K6_WEB_DASHBOARD_EXPORT_CLOSED` e `K6_WEB_DASHBOARD_EXPORT_OPEN` definem o arquivo de cada cenário; o inicializador envia o valor correspondente como `K6_WEB_DASHBOARD_EXPORT`. Variáveis já definidas no ambiente têm precedência sobre as do `.env`. O arquivo `.env` é ignorado pelo Git; não armazene credenciais no exemplo.

O comando `todos` remove os arquivos HTML e JSON diretamente em `relatorios` uma única vez antes de executar o fechado e depois o aberto, mesmo que o fechado falhe. Os relatórios configurados devem ser arquivos HTML distintos diretamente nessa pasta. **Mova para outra pasta as evidências que desejar preservar antes de executá-lo.** Outros arquivos e subpastas não são removidos. Se a limpeza falhar, nenhum cenário é iniciado.

Para as etapas aprovadas, altere `CLOSED_VUS` ou `OPEN_RATE` no `.env` e execute cada cenário separadamente com `node --env-file=.env .\run.cjs fechado` ou `node --env-file=.env .\run.cjs aberto`, usando `10`, `30` e `60`, interrompendo a escalada ao identificar dois endpoints fora do SLO. Execuções individuais não limpam a pasta; altere o nome do relatório para preservar as evidências de cada etapa. As duas variáveis aceitam apenas inteiros positivos e têm valor padrão `10`.

A opção de porta `-1` desativa o servidor HTTP do dashboard, mas ainda exporta o relatório. Verifique o código de saída: `0` significa que os thresholds passaram; um código diferente de zero precisa ser investigado. Para `todos`, o primeiro código diferente de zero é retornado após ambos os cenários. Pare a API no primeiro terminal com `Ctrl+C`.

**Segurança:** não use `--http-debug=full` com credenciais. A opção `--summary-export` do k6 v2.4.0 inclui os dados retornados pelo `setup`, inclusive token e senha; não publique sua saída sem remover esses dados. Os JSONs incluídos neste projeto tiveram `setup_data` removido.

## Onde estão os conceitos

| Conceito | Aplicação |
|---|---|
| Ramp-up e ramp-down | Em [fechado.js](./fechado.js), `ramping-vus` usa `stages`: 15 s de subida, 60 s no alvo `CLOSED_VUS` e 15 s de descida. `gracefulRampDown` permite concluir iterações já iniciadas, que podem ultrapassar os 90 s. |
| Think time | Em [fechado.js](./fechado.js), `sleep(1)` pausa entre as ações e após o fluxo. É uma hipótese didática, não uma medição de usuários reais. No aberto não há pausa artificial: a taxa de chegada já é controlada pelo executor. |
| Checks | Em [src/api.js](./src/api.js), `check` verifica 201 no cadastro e 200 nas consultas; o setup também verifica cadastro e login. Checks descrevem resultados individuais e não interrompem o teste automaticamente. |
| Thresholds | Em [src/config.js](./src/config.js), cada endpoint exercitado exige ao menos uma request, média `http_req_duration <= 400 ms` e taxa `erros_aplicacao <= 1%`. Há ainda limites zero para 4xx, falhas de transporte, status inesperados abaixo de 500 e iterações descartadas. Um 5xx pode falhar no check e ainda estar dentro do SLO de 1%. |
| Dados únicos | Em [src/api.js](./src/api.js), `preparar` gera 16 bytes criptograficamente aleatórios para identificar a execução; `cadastrar` combina esse identificador com `iterationInTest`, único dentro do cenário, inclusive entre VUs. Entre execuções, uma colisão aleatória é extremamente improvável, mas não impossível. A senha temporária também é aleatória; não há dados pessoais reais. |
| Reaproveitamento de dados | O token retornado pelo login no setup é passado ao cenário e usado como `Bearer` em `GET /orders`, em [src/api.js](./src/api.js). Se o setup falhar ou não houver token, o teste é interrompido. |
| Variáveis de ambiente | [`.env.example`](./.env.example) documenta as variáveis carregadas de `.env`: `BASE_URL` escolhe a API, `CLOSED_VUS` e `OPEN_RATE` configuram a carga e `K6_WEB_DASHBOARD_*` configuram o dashboard e os relatórios. Nunca coloque credenciais no código nem em relatórios publicados. |
| Massa externa e SharedArray | [data/buscas.json](./data/buscas.json) contém termos fictícios. [src/config.js](./src/config.js) carrega e valida a massa uma vez em `SharedArray`; [src/api.js](./src/api.js) escolhe um termo por iteração. O array é somente leitura e compartilhado entre VUs. |
| Setup | Cada script exporta `setup()` e chama `preparar` em [src/api.js](./src/api.js): cria um usuário, autentica e retorna os dados necessários aos VUs. O login ocorre uma vez por execução, não uma vez por iteração. |
| Métricas customizadas | [src/api.js](./src/api.js) cria `cadastros_realizados` (`Counter`), `erros_aplicacao`, `requisicoes_4xx`, `erros_transporte` e `status_inesperado` (`Rate`). Cada request do cenário recebe uma tag fixa de endpoint. |
| Modelo fechado | [fechado.js](./fechado.js) limita a quantidade de VUs. Cada VU só inicia outra iteração ao terminar a anterior; se a API ficar lenta, a vazão tende a cair. O fluxo cadastra usuário, lista produtos, busca e lista pedidos. |
| Modelo aberto | [aberto.js](./aberto.js) usa `constant-arrival-rate` durante 60 s, com taxa `OPEN_RATE` por segundo, 120 VUs pré-alocados e até 200. Cada iteração executa uma consulta, alternando produtos, busca e pedidos. A taxa programada é de **início de iterações**, não garantia de throughput; confira `iterations`, `http_reqs` e `dropped_iterations`. |
| Modularização | [src/api.js](./src/api.js) concentra requests, autenticação e métricas; [src/config.js](./src/config.js) concentra configuração, massa e thresholds; os scripts na raiz definem cada carga. |

`http_req_duration` soma envio, espera e recebimento, sem DNS e estabelecimento de conexão. A taxa `erros_aplicacao` considera respostas 5xx entre todas as tentativas do endpoint; respostas 4xx e falhas de transporte são contadas separadamente e exigem investigação antes de qualquer atribuição à aplicação. Um 4xx pode ter outras causas além de entrada inválida. O `setup` não entra nesses recortes por endpoint. O teste cobre apenas os quatro endpoints indicados, não a API inteira.

## Resultados observados

Execução local anterior em 8/12/2026, com Node.js v24.15.0, k6 v2.4.0 e API no commit `2aa7a155eaf4d2de665940fcfa5a9d8cfc5e3119`. Ela utilizou os perfis anteriores de 5 VUs e 1 iteração/s por 35 s, não os perfis atualmente configurados. A API foi iniciada em `127.0.0.1:38081`; nenhum ambiente remoto foi submetido à carga.

| Cenário | Request | Amostras | Média | 5xx |
|---|---|---:|---:|---:|
| Fechado | `POST /auth/register` | 39 | 14,75 ms | 0% |
| Fechado | `GET /products?page=1&limit=10` | 39 | 57,30 ms | 0% |
| Fechado | `GET /search/products?q=<termo>&page=1&limit=10` | 39 | 57,55 ms | 0% |
| Fechado | `GET /orders` com token | 39 | 57,08 ms | 0% |
| Aberto | `GET /products?page=1&limit=10` | 12 | 57,69 ms | 0% |
| Aberto | `GET /search/products?q=<termo>&page=1&limit=10` | 12 | 59,49 ms | 0% |
| Aberto | `GET /orders` com token | 12 | 57,31 ms | 0% |

Ambos terminaram com código 0, checks 100%, sem 4xx, falhas de transporte ou iterações descartadas. O fechado concluiu 39 iterações; o aberto concluiu 36 e reportou aproximadamente 1,026 iterações/s no resumo, valor observado e não a taxa configurada. O setup adiciona duas requests fora das amostras da tabela. A API também passou seus 21 testes funcionais. Um teste adicional com a API indisponível falhou no setup como esperado.

As evidências originalmente incluídas em `relatorios` serão removidas na próxima execução de `todos`, salvo se forem movidas antes. Os JSONs históricos são resumos do k6 com `setup_data` removido; os HTMLs são exportações do dashboard nativo.

### Escalada de carga para o bônus

Em 13/12/2026, a mesma revisão da API foi executada localmente em `127.0.0.1:38081`, com Node.js v24.15.0 e k6 v2.4.0. Cada etapa foi uma execução separada, com 60 s de sustentação; no fechado, houve ainda 15 s de subida e 15 s de descida. Valores abaixo representam a execução inteira, inclusive rampas e conclusão de iterações, não apenas a sustentação.

| Cenário | Endpoint | Amostras | Média | 5xx |
|---|---|---:|---:|---:|
| Fechado, 10 VUs | `POST /auth/register` | 184 | 15,53 ms | 0% |
| Fechado, 10 VUs | `GET /products` | 184 | 57,89 ms | 0% |
| Fechado, 10 VUs | `GET /search/products` | 184 | 59,24 ms | 0% |
| Fechado, 10 VUs | `GET /orders` | 184 | 57,25 ms | 0% |
| Fechado, 30 VUs | `POST /auth/register` | 552 | 15,45 ms | 0% |
| Fechado, 30 VUs | `GET /products` | 552 | 58,69 ms | 0% |
| Fechado, 30 VUs | `GET /search/products` | 552 | 59,04 ms | 0% |
| Fechado, 30 VUs | `GET /orders` | 552 | 58,71 ms | 0% |
| Fechado, 60 VUs | `POST /auth/register` | 1.066 | 19,66 ms | 0% |
| Fechado, 60 VUs | `GET /products` | 1.066 | 200,70 ms | 0% |
| Fechado, 60 VUs | `GET /search/products` | 1.066 | 59,89 ms | 0% |
| Fechado, 60 VUs | `GET /orders` | 1.066 | 59,91 ms | **13,88%** (148) |
| Aberto, 10 iterações/s | `GET /products` | 201 | 58,51 ms | 0% |
| Aberto, 10 iterações/s | `GET /search/products` | 200 | 59,95 ms | 0% |
| Aberto, 10 iterações/s | `GET /orders` | 200 | 58,64 ms | 0% |
| Aberto, 30 iterações/s | `GET /products` | 601 | 79,86 ms | 0% |
| Aberto, 30 iterações/s | `GET /search/products` | 600 | 59,73 ms | 0% |
| Aberto, 30 iterações/s | `GET /orders` | 600 | 58,59 ms | **1,67%** (10) |
| Aberto, 60 iterações/s | `GET /products` | 1.201 | 304,33 ms | 0% |
| Aberto, 60 iterações/s | `GET /search/products` | 1.200 | **477,20 ms** | 0% |
| Aberto, 60 iterações/s | `GET /orders` | 1.200 | 51,74 ms | **13,50%** (162) |

O bônus foi observado: `GET /search/products` ultrapassou 400 ms de média e `GET /orders` ultrapassou 1% de erros. As etapas não tiveram 4xx, falhas de transporte, status inesperados abaixo de 500 ou iterações descartadas. O k6 retornou código 99 nas etapas em que os thresholds falharam e 0 nas demais. No aberto de 60 iterações/s, foram concluídas 3.601 iterações, com taxa média reportada de 58,07/s considerando também a conclusão das iterações pendentes; não equivale à taxa de chegada configurada.