'use strict';

// Compatibility CLI and exports; the release orchestrator uses the helpers directly.
async function main() {
  const targets=process.argv.slice(2);if(targets.length!==1||targets[0]!=='nsis')throw Error('La publication Windows utilise uniquement NSIS. Usage : npm run build-installer');
  await require('./release-windows').releaseWindows();return 0;
}

module.exports = require('./windows-build-tools');
if (require.main === module) main().then(code => { process.exitCode = code; }).catch(error => {
  console.error(`[build] ${error.message}`);
  process.exitCode = 1;
});
