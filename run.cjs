const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const reportsDirectory = path.join(__dirname, 'relatorios');

function run(scenario) {
  const exports = {
    aberto: 'K6_WEB_DASHBOARD_EXPORT_OPEN',
    fechado: 'K6_WEB_DASHBOARD_EXPORT_CLOSED',
  };
  if (!Object.hasOwn(exports, scenario)) {
    console.error('Informe o cenário: aberto, fechado ou todos.');
    return 1;
  }

  const report = process.env[exports[scenario]];
  if (!report) {
    console.error(`Configure ${exports[scenario]} no arquivo .env.`);
    return 1;
  }

  const result = childProcess.spawnSync('k6', ['run', `${scenario}.js`], {
    stdio: 'inherit',
    env: { ...process.env, K6_WEB_DASHBOARD_EXPORT: report },
  });
  if (result.error) {
    console.error(`Não foi possível iniciar o k6: ${result.error.message}`);
    return 1;
  }
  if (result.status === null) {
    console.error(`Execução do k6 interrompida: ${result.signal}.`);
    return 1;
  }
  return result.status;
}

function runAll() {
  const closed = process.env.K6_WEB_DASHBOARD_EXPORT_CLOSED;
  const open = process.env.K6_WEB_DASHBOARD_EXPORT_OPEN;
  if (!closed || !open) {
    console.error('Configure os relatórios dos cenários aberto e fechado no arquivo .env.');
    return 1;
  }

  const reports = [closed, open].map((report) => path.resolve(report));
  const normalize = (value) => process.platform === 'win32' ? value.toLowerCase() : value;
  if (reports.some((report) =>
    normalize(path.dirname(report)) !== normalize(reportsDirectory) ||
    path.extname(report).toLowerCase() !== '.html') ||
    normalize(reports[0]) === normalize(reports[1])) {
    console.error('Configure arquivos HTML distintos diretamente na pasta relatorios.');
    return 1;
  }

  try {
    fs.mkdirSync(reportsDirectory, { recursive: true });
    for (const entry of fs.readdirSync(reportsDirectory, { withFileTypes: true })) {
      if (entry.isFile() && ['.html', '.json'].includes(path.extname(entry.name).toLowerCase())) {
        fs.unlinkSync(path.join(reportsDirectory, entry.name));
      }
    }
  } catch (error) {
    console.error(`Não foi possível limpar os relatórios: ${error.message}`);
    return 1;
  }

  const closedStatus = run('fechado');
  const openStatus = run('aberto');
  return closedStatus || openStatus;
}

if (require.main === module) {
  process.exitCode = process.argv[2] === 'todos' ? runAll() : run(process.argv[2]);
}

module.exports = { run, runAll };
