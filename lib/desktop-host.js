'use strict';
// The main process posts the bootstrap before any ordinary engine RPC.
// Never accept credentials from the environment, command line or renderer.
process.parentPort.once('message', ({data}) => {
  require('./desktop-session').init(data);
  require('./server-host');
});
