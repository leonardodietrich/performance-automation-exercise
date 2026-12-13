import { sleep } from 'k6';
import { positiveInteger, thresholds } from './src/config.js';
import { preparar, cadastrar, listarProdutos, buscarProdutos, listarPedidos } from './src/api.js';

export const options = {
  scenarios: {
    fechado: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '15s', target: positiveInteger('CLOSED_VUS', 10) },
        { duration: '60s', target: positiveInteger('CLOSED_VUS', 10) },
        { duration: '15s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: thresholds(['register', 'products', 'search', 'orders']),
};

export function setup() {
  return preparar();
}

export default function (data) {
  cadastrar(data);
  sleep(1);
  listarProdutos();
  sleep(1);
  buscarProdutos();
  sleep(1);
  listarPedidos(data.token);
  sleep(1);
}
