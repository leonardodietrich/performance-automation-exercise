import exec from 'k6/execution';
import { positiveInteger, thresholds } from './src/config.js';
import { preparar, listarProdutos, buscarProdutos, listarPedidos } from './src/api.js';

export const options = {
  scenarios: {
    aberto: {
      executor: 'constant-arrival-rate',
      rate: positiveInteger('OPEN_RATE', 10),
      timeUnit: '1s',
      duration: '60s',
      preAllocatedVUs: 120,
      maxVUs: 200,
    },
  },
  thresholds: thresholds(['products', 'search', 'orders']),
};

export function setup() {
  return preparar();
}

export default function (data) {
  switch (exec.scenario.iterationInTest % 3) {
    case 0:
      listarProdutos();
      break;
    case 1:
      buscarProdutos();
      break;
    case 2:
      listarPedidos(data.token);
      break;
  }
}
