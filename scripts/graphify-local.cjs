'use strict';
// Developer-only CLI. No npm dependency, hook, live database or semantic backend.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const VERSION = '0.9.129';
const OUT = '.release-work/graphify/graphify-out';
const GRAPH = path.join(ROOT, OUT, 'graph.json');
const REPORT = path.join(ROOT, OUT, 'GRAPH_REPORT.md');
const OS_ENV = new Set([
  'PATH', 'PATHEXT', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'SYSTEMDRIVE',
  'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'HOMEDRIVE', 'HOMEPATH',
  'TMP', 'TEMP', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE',
  'XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'USER', 'USERNAME',
]);

function childEnv(parent = process.env) {
  const clean = Object.fromEntries(Object.entries(parent)
    .filter(([name]) => OS_ENV.has(name.toUpperCase())));
  return {
    ...clean, GRAPHIFY_BACKEND: 'none', GRAPHIFY_OUT: OUT,
    GRAPHIFY_QUERY_LOG_DISABLE: '1', GRAPHIFY_NO_AUTO_REFRESH: '1',
    GRAPHIFY_ALLOW_LOCAL_PROVIDERS: '0', GRAPHIFY_NO_TIPS: '1',
    GRAPHIFY_NO_CTA: '1', GRAPHIFY_GOOGLE_WORKSPACE: '0',
  };
}

function invoke(args) {
  const executable = process.platform === 'win32' ? 'graphify.exe' : 'graphify';
  const result = spawnSync(executable, args, {
    cwd: ROOT, env: childEnv(), stdio: 'inherit', shell: false,
  });
  if (result.error) {
    throw Error('Graphify unavailable: install graphifyy[sql]==' + VERSION + ' in an isolated tool environment. ' + result.error.message);
  }
  if (result.status !== 0) throw Error('Graphify exited with status ' + result.status);
}

function checkGraph() {
  const graph = JSON.parse(fs.readFileSync(GRAPH, 'utf8'));
  const actual = graph.graph?.graphify_version;
  if (actual !== VERSION) throw Error('Unexpected Graphify version: ' + actual + '; expected ' + VERSION);
  if (!Array.isArray(graph.nodes) || !graph.nodes.length ||
      !Array.isArray(graph.links ?? graph.edges) || !(graph.links ?? graph.edges).length) {
    throw Error('Empty or invalid graph');
  }
  if (!fs.statSync(REPORT).isFile()) throw Error('Missing graph report');
  return { nodes: graph.nodes.length, edges: (graph.links ?? graph.edges).length };
}

function run(argv) {
  const [command, ...args] = argv;
  if (command === 'build' && args.length === 0) {
    // The pinned CLI accepts 'none' only through GRAPHIFY_BACKEND, not --backend.
    invoke(['extract', '.', '--code-only', '--max-workers', '4']);
    // Capture the extract-time accounting before cluster-only replaces analysis.
    const analysis = JSON.parse(fs.readFileSync(path.join(ROOT, OUT, '.graphify_analysis.json'), 'utf8'));
    if (analysis.tokens?.input !== 0 || analysis.tokens?.output !== 0) {
      throw Error('Expected zero input and output LLM tokens in extraction');
    }
    console.log('ALM Graphify extraction: 0 input / 0 output LLM tokens.');
    // Extract writes the graph and analysis; generate the report separately,
    // explicitly disabling semantic community labels.
    invoke(['cluster-only', '.', '--graph', GRAPH, '--no-label']);
    const stats = checkGraph();
    console.log('ALM Graphify ' + VERSION + ': ' + stats.nodes + ' nodes, ' + stats.edges + ' edges.');
    return;
  }
  const arity = { query: 1, explain: 1, path: 2, affected: 1, cycles: 0 };
  if (!Object.hasOwn(arity, command) || args.length !== arity[command] ||
      args.some(arg => !arg.trim() || arg.startsWith('-'))) {
    throw Error('Usage: node scripts/graphify-local.cjs build | query "question" | explain "symbol" | path "from" "to" | affected "symbol" | cycles');
  }
  checkGraph();
  const options = command === 'query' ? ['--budget', '2000'] : [];
  invoke([command, ...args, ...options, '--graph', GRAPH]);
}

if (require.main === module) {
  try { run(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { childEnv, VERSION, OUT, run };
