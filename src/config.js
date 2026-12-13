import { SharedArray } from 'k6/data';

export const baseUrl = (__ENV.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');

export function positiveInteger(name, fallback) {
  const value = __ENV[name] === undefined ? fallback : Number(__ENV[name]);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} deve ser um inteiro positivo.`);
  }
  return value;
}

export const buscas = new SharedArray('termos de busca', () => {
  const dados = JSON.parse(open('../data/buscas.json'));
  if (!Array.isArray(dados) || dados.length === 0 || dados.some((termo) => typeof termo !== 'string' || !termo.trim())) {
    throw new Error('A massa de buscas deve conter pelo menos um termo não vazio.');
  }
  return dados;
});

export function thresholds(endpoints) {
  const limites = {
    'requisicoes_4xx': ['rate==0'],
    'erros_transporte': ['rate==0'],
    'status_inesperado': ['rate==0'],
    'dropped_iterations': ['count==0'],
  };
  for (const endpoint of endpoints) {
    limites[`http_reqs{endpoint:${endpoint}}`] = ['count>0'];
    limites[`http_req_duration{endpoint:${endpoint}}`] = ['avg<=400'];
    limites[`erros_aplicacao{endpoint:${endpoint}}`] = ['rate<=0.01'];
  }
  return limites;
}
