const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { run, runAll } = require('../run.cjs');

function configureReports(t, closed, open) {
  const previous = {
    K6_WEB_DASHBOARD_EXPORT_CLOSED: process.env.K6_WEB_DASHBOARD_EXPORT_CLOSED,
    K6_WEB_DASHBOARD_EXPORT_OPEN: process.env.K6_WEB_DASHBOARD_EXPORT_OPEN,
  };
  t.after(() => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  process.env.K6_WEB_DASHBOARD_EXPORT_CLOSED = closed;
  process.env.K6_WEB_DASHBOARD_EXPORT_OPEN = open;
}

test('passa a configuração e o relatório específico de cada cenário ao k6', (t) => {
  const originalClosed = process.env.K6_WEB_DASHBOARD_EXPORT_CLOSED;
  const originalOpen = process.env.K6_WEB_DASHBOARD_EXPORT_OPEN;
  t.after(() => {
    if (originalClosed === undefined) delete process.env.K6_WEB_DASHBOARD_EXPORT_CLOSED;
    else process.env.K6_WEB_DASHBOARD_EXPORT_CLOSED = originalClosed;
    if (originalOpen === undefined) delete process.env.K6_WEB_DASHBOARD_EXPORT_OPEN;
    else process.env.K6_WEB_DASHBOARD_EXPORT_OPEN = originalOpen;
  });
  process.env.K6_WEB_DASHBOARD_EXPORT_CLOSED = 'closed.html';
  process.env.K6_WEB_DASHBOARD_EXPORT_OPEN = 'open.html';
  const spawn = t.mock.method(childProcess, 'spawnSync', () => ({ status: 0 }));

  assert.equal(run('fechado'), 0);
  assert.equal(run('aberto'), 0);
  assert.deepEqual(spawn.mock.calls.map(({ arguments: args }) => [
    args[0], args[1], args[2].env.K6_WEB_DASHBOARD_EXPORT,
  ]), [
    ['k6', ['run', 'fechado.js'], 'closed.html'],
    ['k6', ['run', 'aberto.js'], 'open.html'],
  ]);
});

test('propaga a falha do k6 para quem executa o cenário', (t) => {
  const original = process.env.K6_WEB_DASHBOARD_EXPORT_OPEN;
  t.after(() => {
    if (original === undefined) delete process.env.K6_WEB_DASHBOARD_EXPORT_OPEN;
    else process.env.K6_WEB_DASHBOARD_EXPORT_OPEN = original;
  });
  process.env.K6_WEB_DASHBOARD_EXPORT_OPEN = 'open.html';
  t.mock.method(childProcess, 'spawnSync', () => ({ status: 99 }));

  assert.equal(run('aberto'), 99);
});

test('rejeita cenários inválidos sem iniciar o k6', (t) => {
  const spawn = t.mock.method(childProcess, 'spawnSync');
  t.mock.method(console, 'error', () => {});

  assert.equal(run('invalido'), 1);
  assert.equal(spawn.mock.callCount(), 0);
});

test('carrega o arquivo de exemplo e o repassa ao processo k6', () => {
  const env = { ...process.env };
  for (const name of [
    'BASE_URL', 'CLOSED_VUS', 'OPEN_RATE', 'K6_WEB_DASHBOARD',
    'K6_WEB_DASHBOARD_PORT', 'K6_WEB_DASHBOARD_PERIOD',
    'K6_WEB_DASHBOARD_EXPORT_OPEN', 'K6_WEB_DASHBOARD_EXPORT_CLOSED',
  ]) delete env[name];
  const script = `
    require('node:child_process').spawnSync = (command, args, options) => {
      const { BASE_URL, OPEN_RATE, K6_WEB_DASHBOARD, K6_WEB_DASHBOARD_EXPORT } = options.env;
      console.log(JSON.stringify({ command, args, BASE_URL, OPEN_RATE, K6_WEB_DASHBOARD, K6_WEB_DASHBOARD_EXPORT }));
      return { status: 0 };
    };
    process.exitCode = require('./run.cjs').run('aberto');
  `;
  const output = childProcess.execFileSync(process.execPath, ['--env-file=.env.example', '-e', script], {
    cwd: path.join(__dirname, '..'),
    env,
    encoding: 'utf8',
  });

  assert.deepEqual(JSON.parse(output), {
    command: 'k6',
    args: ['run', 'aberto.js'],
    BASE_URL: 'http://localhost:3000',
    OPEN_RATE: '10',
    K6_WEB_DASHBOARD: 'true',
    K6_WEB_DASHBOARD_EXPORT: 'relatorios\\aberto.html',
  });
});

test('limpa relatórios uma vez antes dos dois cenários e propaga a primeira falha', (t) => {
  const directory = path.join(__dirname, '..', 'relatorios');
  configureReports(t, path.join(directory, 'fechado.html'), path.join(directory, 'aberto.html'));
  const events = [];
  t.mock.method(fs, 'mkdirSync', () => {});
  t.mock.method(fs, 'readdirSync', () => [
    { name: 'antigo.html', isFile: () => true },
    { name: 'antigo.json', isFile: () => true },
    { name: 'notas.txt', isFile: () => true },
    { name: 'pasta.html', isFile: () => false },
  ]);
  t.mock.method(fs, 'unlinkSync', (file) => events.push(`remove:${path.basename(file)}`));
  t.mock.method(childProcess, 'spawnSync', (command, args) => {
    events.push(`run:${args[1]}`);
    return { status: args[1] === 'fechado.js' ? 99 : 0 };
  });

  assert.equal(runAll(), 99);
  assert.deepEqual(events, [
    'remove:antigo.html', 'remove:antigo.json', 'run:fechado.js', 'run:aberto.js',
  ]);
});

test('não executa cenários quando a limpeza falha', (t) => {
  const directory = path.join(__dirname, '..', 'relatorios');
  configureReports(t, path.join(directory, 'fechado.html'), path.join(directory, 'aberto.html'));
  t.mock.method(fs, 'mkdirSync', () => {});
  t.mock.method(fs, 'readdirSync', () => [{ name: 'antigo.html', isFile: () => true }]);
  t.mock.method(fs, 'unlinkSync', () => { throw new Error('acesso negado'); });
  const error = t.mock.method(console, 'error', () => {});
  const spawn = t.mock.method(childProcess, 'spawnSync');

  assert.equal(runAll(), 1);
  assert.match(error.mock.calls[0].arguments[0], /acesso negado/);
  assert.equal(spawn.mock.callCount(), 0);
});

test('rejeita relatórios iguais ou fora da pasta antes de limpar', (t) => {
  const directory = path.join(__dirname, '..', 'relatorios');
  const closed = path.join(directory, 'fechado.html');
  configureReports(t, closed, closed);
  const mkdir = t.mock.method(fs, 'mkdirSync');
  const spawn = t.mock.method(childProcess, 'spawnSync');
  t.mock.method(console, 'error', () => {});

  assert.equal(runAll(), 1);
  process.env.K6_WEB_DASHBOARD_EXPORT_OPEN = path.join(__dirname, 'aberto.html');
  assert.equal(runAll(), 1);
  assert.equal(mkdir.mock.callCount(), 0);
  assert.equal(spawn.mock.callCount(), 0);
});

test('mantém os dois novos relatórios após limpar evidências antigas', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'k6-run-test-'));
  const directory = path.join(root, 'relatorios');
  const copiedRunner = path.join(root, 'run.cjs');
  fs.mkdirSync(directory);
  fs.copyFileSync(path.join(__dirname, '..', 'run.cjs'), copiedRunner);
  for (const name of ['antigo.html', 'antigo.json', 'notas.txt']) {
    fs.writeFileSync(path.join(directory, name), 'anterior');
  }
  t.after(() => {
    delete require.cache[copiedRunner];
    for (const name of ['antigo.html', 'antigo.json', 'notas.txt', 'fechado.html', 'aberto.html']) {
      const file = path.join(directory, name);
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
    fs.rmdirSync(directory);
    fs.unlinkSync(copiedRunner);
    fs.rmdirSync(root);
  });
  configureReports(t, path.join(directory, 'fechado.html'), path.join(directory, 'aberto.html'));
  t.mock.method(childProcess, 'spawnSync', (command, args, options) => {
    fs.writeFileSync(options.env.K6_WEB_DASHBOARD_EXPORT, args[1]);
    return { status: 0 };
  });

  assert.equal(require(copiedRunner).runAll(), 0);
  assert.deepEqual(fs.readdirSync(directory).sort(), ['aberto.html', 'fechado.html', 'notas.txt']);
  assert.equal(fs.readFileSync(path.join(directory, 'fechado.html'), 'utf8'), 'fechado.js');
  assert.equal(fs.readFileSync(path.join(directory, 'aberto.html'), 'utf8'), 'aberto.js');
});
