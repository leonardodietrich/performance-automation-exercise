import http from 'k6/http';
import { check } from 'k6';
import { randomBytes } from 'k6/crypto';
import { Rate, Counter } from 'k6/metrics';
import exec from 'k6/execution';
import { baseUrl, buscas } from './config.js';

const errosAplicacao = new Rate('erros_aplicacao');
const requisicoes4xx = new Rate('requisicoes_4xx');
const errosTransporte = new Rate('erros_transporte');
const statusInesperado = new Rate('status_inesperado');
const cadastros = new Counter('cadastros_realizados');

function aleatorioHex(bytes) {
  return Array.from(new Uint8Array(randomBytes(bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function requisicao(method, path, endpoint, expectedStatus, body, token) {
  const headers = {};
  if (body !== null) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = http.request(method, `${baseUrl}${path}`, body === null ? null : JSON.stringify(body), {
    headers,
    tags: { name: endpoint, endpoint },
  });
  const tags = { endpoint };
  errosAplicacao.add(response.status >= 500 && response.status <= 599, tags);
  requisicoes4xx.add(response.status >= 400 && response.status <= 499, tags);
  errosTransporte.add(response.status === 0, tags);
  statusInesperado.add(response.status > 0 && response.status < 500 && response.status !== expectedStatus, tags);
  check(response, { [`${endpoint}: status ${expectedStatus}`]: (res) => res.status === expectedStatus });
  return response;
}

export function preparar() {
  const runId = aleatorioHex(16);
  const password = aleatorioHex(16);
  const email = `setup-${runId}@example.test`;
  const headers = { 'Content-Type': 'application/json' };
  const cadastro = http.post(`${baseUrl}/auth/register`, JSON.stringify({ name: 'Usuario de teste', email, password }), {
    headers,
    tags: { name: 'setup_register' },
  });
  if (!check(cadastro, { 'setup: cadastro criado': (res) => res.status === 201 })) {
    throw new Error(`Falha no cadastro do setup: status ${cadastro.status}`);
  }
  const login = http.post(`${baseUrl}/auth/login`, JSON.stringify({ email, password }), {
    headers,
    tags: { name: 'setup_login' },
  });
  if (!check(login, { 'setup: login realizado': (res) => res.status === 200 })) {
    throw new Error(`Falha no login do setup: status ${login.status}`);
  }
  const token = login.json('token');
  if (typeof token !== 'string' || !token) throw new Error('Login do setup não retornou um token válido.');
  return { runId, password, token };
}

export function cadastrar(data) {
  const email = `vu-${data.runId}-${exec.scenario.iterationInTest}@example.test`;
  const response = requisicao('POST', '/auth/register', 'register', 201, {
    name: 'Usuario de teste',
    email,
    password: data.password,
  });
  if (response.status === 201) cadastros.add(1);
}

export function listarProdutos() {
  requisicao('GET', '/products?page=1&limit=10', 'products', 200, null);
}

export function buscarProdutos() {
  const termo = buscas[exec.scenario.iterationInTest % buscas.length];
  requisicao('GET', `/search/products?q=${encodeURIComponent(termo)}&page=1&limit=10`, 'search', 200, null);
}

export function listarPedidos(token) {
  requisicao('GET', '/orders', 'orders', 200, null, token);
}
