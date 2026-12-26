const { app, BrowserWindow, ipcMain, dialog, shell, screen, safeStorage, Notification, clipboard } = require("electron");
const fs = require("fs");
const path = require("path");
const { validIpcSender } = require("./lib/local-security");
const releaseMetadata = require("./release-version.json");
const releaseSmoke = require("./lib/release-smoke").prepareReleaseSmoke(app);
// Development candidate sources always use the existing isolated test profile.
// A packaged candidate may only run with the distinct VM preview identity.
if(releaseMetadata.releaseCandidate===true){
  if(!app.isPackaged)process.env.ALM_TEST_PROFILE="1";
  else if(releaseMetadata.qualifier!=="VM TEST")throw Error("ALM_CANDIDATE_VM_ONLY");
}

// Electron 30 sélectionne automatiquement X11 ou Wayland. Le décor côté Wayland
// est activé quand le bureau le prend en charge, sans imposer un backend précis.
if (process.platform === "linux") {
  app.commandLine.appendSwitch("ozone-platform-hint", "auto");
  app.commandLine.appendSwitch("enable-features", "WaylandWindowDecorations");
}

// Opt-in test profile. Default userData/appId/icon stay unchanged.
if (!releaseSmoke && process.env.ALM_TEST_PROFILE === "1") {
  const testProfile = path.join(app.getPath("appData"), "anime-local-manager-audit-beta29");
  fs.mkdirSync(testProfile, {recursive: true});
  app.setPath("userData", testProfile);
  app.setPath("sessionData", testProfile);
}

app.commandLine.appendSwitch('disk-cache-size','134217728');
const localOnly=require('./lib/local-only').start(path.join(app.getPath('userData'),'data'));
if(localOnly)app.commandLine.appendSwitch('disable-background-networking');
let maintenanceMode=(process.argv||[]).includes('--maintenance');
const removeMaintenance=(process.argv||[]).includes('--remove-maintenance');
const gotSingleInstanceLock = removeMaintenance||app.requestSingleInstanceLock();
let restartNonce=process.env.ALM_RESTART_NONCE;
delete process.env.ALM_RESTART_NONCE;
let installRequest=null,skipExitInstall=false;
let appUpdater=null,scheduler=null,updateInProgress=false;
let mainWindow = null;
let server = null;
const streamStore = require('./lib/streaming-sources');
let activeServerOrigin = null;
let desktopProof = null;
const desktopSession = require('./lib/desktop-session');
let serverModule = null;
let startServer = null;
let defaultPort = 3123;
let engineSupervisor = null;

const SUPPORTED_APP_LANGUAGES = new Set(["fr", "en", "ja", "es", "de", "pt-BR", "zh-CN"]);

function normalizeAppLanguage(value) {
  const raw = String(value || "").trim().replace(/_/g, "-").toLowerCase();
  if (raw === "pt" || raw.startsWith("pt-br")) return "pt-BR";
  if (raw.startsWith("fr")) return "fr";
  if (raw.startsWith("en")) return "en";
  if (raw.startsWith("ja")) return "ja";
  if (raw.startsWith("es")) return "es";
  if (raw.startsWith("de")) return "de";
  if (raw === "zh" || raw.startsWith("zh-cn") || raw.startsWith("zh-hans")) return "zh-CN";
  return "en";
}

function appLanguageFile() {
  return path.join(app.getPath("userData"), "app-language.txt");
}

function readAppLanguage() {
  try {
    const value = fs.readFileSync(appLanguageFile(), "utf8").trim();
    return SUPPORTED_APP_LANGUAGES.has(value) ? value : "";
  } catch {
    return "";
  }
}

function writeAppLanguage(value) {
  const normalized = normalizeAppLanguage(value);
  if (!SUPPORTED_APP_LANGUAGES.has(normalized)) return "";
  try {
    fs.mkdirSync(app.getPath("userData"), { recursive: true });
    fs.writeFileSync(appLanguageFile(), normalized, "utf8");
    return normalized;
  } catch {
    return "";
  }
}

function prepareWritableDataFolders() {
  // Conserver le même nom d'application et donc le même dossier userData que les
  // versions précédentes : aucune migration risquée de la bibliothèque locale.
  const userData = app.getPath("userData");
  const dataDir = path.join(userData, "data");
  const imagesDir = path.join(userData, "images");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(imagesDir, { recursive: true });
  process.env.ALM_DATA_DIR = dataDir;
  process.env.ALM_IMAGES_DIR = imagesDir;
}

function readWindowState() {
  try {
    const file = path.join(app.getPath("userData"), "window-state.json");
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

function writeWindowState(bounds) {
  try {
    const file = path.join(app.getPath("userData"), "window-state.json");
    fs.writeFileSync(file, JSON.stringify(bounds || {}, null, 2), "utf8");
  } catch {}
}

function visibleWindowState(saved) {
  const candidate = {
    width: Math.max(1000, Number(saved.width) || 1400),
    height: Math.max(700, Number(saved.height) || 900),
    x: Number.isFinite(Number(saved.x)) ? Number(saved.x) : undefined,
    y: Number.isFinite(Number(saved.y)) ? Number(saved.y) : undefined
  };
  if (candidate.x === undefined || candidate.y === undefined) return candidate;
  const visible = screen.getAllDisplays().some(display => {
    const area = display.workArea;
    return candidate.x < area.x + area.width - 80
      && candidate.x + candidate.width > area.x + 80
      && candidate.y < area.y + area.height - 60
      && candidate.y + candidate.height > area.y + 60;
  });
  if (!visible) {
    delete candidate.x;
    delete candidate.y;
  }
  return candidate;
}

function appIconPath() {
  const file = process.platform === "win32" ? "anime-local-manager.ico" : "anime-local-manager-logo.png";
  return path.join(__dirname, "public", "assets", file);
}

async function openSafeExternal(url) {
  if (releaseSmoke) return;
  try {
    const target = streamStore.validateUrl(url);
    if (new URL(target).origin === activeServerOrigin) return;
    await shell.openExternal(target);
  } catch {
    // Refused link or no system browser. Never log the URL or its query.
  }
}

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.focus();
}

const displayPreferences=require('./lib/display-preferences');
function windowState(){return {fullscreen:mainWindow?.isFullScreen?.()===true,maximized:mainWindow?.isMaximized?.()===true,minimized:mainWindow?.isMinimized?.()===true};}
let displayRevision=0,displayExit=null;
function readDisplayPreferences(){try{return displayPreferences.normalize(JSON.parse(fs.readFileSync(path.join(app.getPath('userData'),'display-settings.json'),'utf8')));}catch{return displayPreferences.normalize();}}
function applyDisplayPreferences(input,persist=false){
 const preference=displayPreferences.normalize(input);
 if(!mainWindow||mainWindow.isDestroyed())return preference;
 const win=mainWindow,revision=++displayRevision;
 const apply=()=>{
  if(win!==mainWindow||win.isDestroyed()||revision!==displayRevision)return readDisplayPreferences();
  const display=screen.getDisplayMatching(win.getBounds());
  if(preference.mode!=='fullscreen'||!win.isFullScreen?.()){
   win.unmaximize();win.setBounds(displayPreferences.bounds(preference,display,readWindowState()||{}));
   if(preference.mode==='maximized')win.maximize();
   if(preference.mode==='fullscreen')win.setFullScreen(true);
  }
  win.webContents.setZoomFactor(preference.size==='large'?1.15:1);
  if(persist)require('./lib/atomic-file').atomicJson(path.join(app.getPath('userData'),'display-settings.json'),preference);
  return preference;
 };
 if(displayExit?.win===win)return displayExit.promise.then(apply);
 if(preference.mode==='fullscreen'||!win.isFullScreen?.())return apply();
 // Windows/macOS may ignore bounds changed before the native fullscreen exit.
 const pending={win,promise:null};displayExit=pending;
 const result=new Promise((resolve,reject)=>{
  let timer,finished=false;
  const cleanup=()=>{clearTimeout(timer);win.removeListener('leave-full-screen',leave);win.removeListener('closed',closed);if(displayExit===pending)displayExit=null;};
  const leave=()=>{if(finished)return;finished=true;cleanup();try{resolve(apply());}catch(error){reject(error);}};
  const closed=()=>{if(finished)return;finished=true;cleanup();resolve(preference);};
  win.once('leave-full-screen',leave);win.once('closed',closed);
  timer=setTimeout(()=>{if(!win.isFullScreen?.())leave();else{finished=true;cleanup();reject(new Error('Fullscreen exit did not complete'));}},3000);
  try{win.setFullScreen(false);}catch(error){finished=true;cleanup();reject(error);}
 });
 pending.promise=result;return result;
}

// A native alert can be clicked before the collection is ready or during a reload.
let episodeTarget=null,pendingEpisodeId=null;
function dispatchEpisode(){
  if(!pendingEpisodeId||!episodeTarget||episodeTarget.isDestroyed()||episodeTarget!==mainWindow?.webContents)return;
  episodeTarget.send('alm-episode-open',pendingEpisodeId);
  pendingEpisodeId=null;
}
function createWindow(serverPort = null) {
  const bounds = visibleWindowState(readWindowState());
  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: Math.min(720,screen.getPrimaryDisplay().workArea.width),
    minHeight: Math.min(480,screen.getPrimaryDisplay().workArea.height),
    title: require('./release-version.json').publicName,
    icon: appIconPath(),
    backgroundColor: "#0f1117",
    show: !releaseSmoke,
    autoHideMenuBar: true,
    frame: false,
    fullscreen: readDisplayPreferences().mode === "fullscreen",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      devTools: !app.isPackaged,
      nodeIntegration: false,
      sandbox: true
    }
  });

  applyDisplayPreferences(readDisplayPreferences());
  mainWindow.webContents.on('did-start-navigation',(_event,_url,inPlace,mainFrame)=>{
    if(mainFrame&&!inPlace)episodeTarget=null;
  });
  desktopSession.attach(mainWindow.webContents, () => {
    if (!desktopProof || !activeServerOrigin) return null;
    return {origin:activeServerOrigin,token:desktopProof};
  });
  if(releaseSmoke||localOnly)mainWindow.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(details,callback)=>{let allowed=false;try{allowed=new URL(details.url).origin===activeServerOrigin;}catch{}callback({cancel:!allowed});});
  mainWindow.webContents.on("did-finish-load",()=>mainWindow?.webContents.setZoomFactor(readDisplayPreferences().size==='large'?1.15:1));
  mainWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  mainWindow.webContents.session.setPermissionCheckHandler(() => false);
  mainWindow.webContents.on("will-attach-webview", event => event.preventDefault());
  mainWindow.on('app-command',(_event,command)=>{if(command==='browser-backward'||command==='browser-forward')mainWindow?.webContents.send('alm-navigation',command==='browser-backward'?'back':'forward');});
  for(const event of ['maximize','unmaximize','enter-full-screen','leave-full-screen','minimize','restore'])mainWindow.on(event,()=>mainWindow?.webContents.send('alm-window-state',windowState()));
  mainWindow.webContents.on('before-input-event',(event,input)=>{if(input.type!=='keyDown'||input.isAutoRepeat||input.key!=='F11')return;event.preventDefault();const current=readDisplayPreferences();Promise.resolve(applyDisplayPreferences({...current,mode:mainWindow.isFullScreen?.()?'windowed':'fullscreen'},true)).catch(error=>console.error('[display]',error.message));});
  mainWindow.once("ready-to-show", () => { if(!releaseSmoke)mainWindow?.show(); });
  if (serverPort !== null) {
    activeServerOrigin = `http://127.0.0.1:${serverPort}`;
    mainWindow.almLoading = mainWindow.loadURL(activeServerOrigin);
  } else {
    mainWindow.almLoading = mainWindow.loadFile(path.join(__dirname, "public", "startup.html"), {query:{lang:readAppLanguage() || normalizeAppLanguage(app.getLocale())}});
  }
  mainWindow.on("close", event => {
    if(process.platform==='win32'&&deferQuitForUpdate(event))return;
    if(installRequest&&appUpdater?.state().phase!=='installing'){event.preventDefault();return;}
    if (mainWindow && !mainWindow.isDestroyed()) writeWindowState(mainWindow.getNormalBounds());
  });
  mainWindow.on("closed", () => { mainWindow = null; });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openSafeExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    try {
      const destination = new URL(url);
      if (destination.origin === activeServerOrigin) return;
    } catch {}
    event.preventDefault();
    openSafeExternal(url);
  });
}

async function startApplication() {
  if(releaseSmoke)require('./lib/release-smoke').checkpoint(releaseSmoke,'window-start');
  // Paint a visible window before synchronous initialization of the bundled database.
  if(!maintenanceMode){createWindow();await mainWindow.almLoading;}
  await new Promise(resolve => setTimeout(resolve, 40));
  if (!maintenanceMode && (!mainWindow || mainWindow.isDestroyed())) return;
  prepareWritableDataFolders();
  if(releaseSmoke)require('./lib/release-smoke').checkpoint(releaseSmoke,'engine-start');
  if(maintenanceMode){process.env.ALM_MAINTENANCE_MODE='1';process.env.ALM_AUTOMATION_STARTUP='0';}
  const systemSecrets=require('./lib/system-secrets');
  const configKey=await systemSecrets.configKey(safeStorage,app.getPath('userData'));
  const utility = require("electron").utilityProcess;
  function launchEngine() {
    activeServerOrigin = null;
    desktopProof = null;
    const token = require('node:crypto').randomBytes(32).toString('hex');
    const credentials = {token,configKey};
    let engine;
    if (utility) {
      engine = require('./lib/server-process').createServerProcess(utility,{credentials});
      engine.onExit(() => {
        if (desktopProof === token) { desktopProof = null; activeServerOrigin = null; }
      });
    } else {
      desktopSession.init(credentials);
      engine = require('./server');
    }
    desktopProof = token;
    return engine;
  }
  serverModule = launchEngine();
  startServer = serverModule.startServer;
  defaultPort = serverModule.PORT;
  server = await startServer(defaultPort);
  if(releaseSmoke)require('./lib/release-smoke').checkpoint(releaseSmoke,'engine-ready');
  const serverPort = Number(server?.almPort || server?.address?.()?.port || defaultPort);
  activeServerOrigin = `http://127.0.0.1:${serverPort}`;
  if(process.platform==='win32')app.setAppUserModelId?.('fr.gentilrobot.animelocalmanager');
  const activeNotifications=new Set();
  const showEpisodeNotification=async item=>{
    if(!Notification?.isSupported?.())return false;
    const language=readAppLanguage()||normalizeAppLanguage(app.getLocale());
    const phrases={fr:`Épisode ${item.episode} diffusé · ${item.source||'AniList'}`,en:`Episode ${item.episode} aired · ${item.source||'AniList'}`,ja:`第${item.episode}話が放送されました · ${item.source||'AniList'}`,es:`Episodio ${item.episode} emitido · ${item.source||'AniList'}`,de:`Folge ${item.episode} ausgestrahlt · ${item.source||'AniList'}`,'pt-BR':`Episódio ${item.episode} exibido · ${item.source||'AniList'}`,'zh-CN':`第 ${item.episode} 集已播出 · ${item.source||'AniList'}`};
    return new Promise(resolve=>{const n=new Notification({title:item.title,body:phrases[language]||phrases.en,icon:path.join(__dirname,'public/assets/anime-local-manager.ico'),silent:true});activeNotifications.add(n);if(activeNotifications.size>64)activeNotifications.delete(activeNotifications.values().next().value);let done=false;const finish=value=>{if(done)return;done=true;clearTimeout(timeout);resolve(value);};const timeout=setTimeout(()=>finish(false),5000);n.once('show',()=>finish(true));n.once('failed',()=>{activeNotifications.delete(n);finish(false);});n.once('close',()=>activeNotifications.delete(n));n.on('click',()=>{if(!Number.isSafeInteger(Number(item.animeId))||Number(item.animeId)<=0)return;pendingEpisodeId=Number(item.animeId);focusMainWindow();dispatchEpisode();});n.show();});
  };
  const showUpdateNotification=require('./lib/desktop-update-notification').createDesktopUpdateNotification({Notification,
    language:()=>readAppLanguage()||normalizeAppLanguage(app.getLocale()),icon:path.join(__dirname,'public/assets/anime-local-manager.ico'),
    open:()=>{focusMainWindow();mainWindow?.webContents.send('alm-update-open');}});
  if(!releaseSmoke&&!maintenanceMode){
    await serverModule.startReleaseNotifications?.(showEpisodeNotification);
    await serverModule.configureUpdateNotifications?.(showUpdateNotification);
  }

  const backupSecrets=await systemSecrets.backupStore(safeStorage,app.getPath('userData'));
  if(backupSecrets)await serverModule.configureBackupSecrets?.(backupSecrets);

  for (const channel of ["pick-folder", "get-language", "set-language", "get-system-locale", "clipboard-write", "media-select-and-scan", "media-associate", "media-undo-batch", "media-dissociate", "media-summary", "media-saved", "media-open-episode", "media-check-episodes", "media-saved-for", "media-relabel-key", "media-undo-relabel", "media-select-one", "media-open-key", "media-remove-key", "media-refresh-scan-links", "stream-list", "stream-put", "stream-remove", "stream-open", "source-overview", "source-display-set", "source-favorite-set", "source-open-favorite"]) {
    ipcMain.removeHandler(channel);
  }
  const portable=process.platform==='win32'?!!process.env.PORTABLE_EXECUTABLE_FILE:!!process.env.APPIMAGE;
  const updateTarget=process.env.PORTABLE_EXECUTABLE_FILE||process.env.APPIMAGE||process.execPath;
  const updaterOptions={current:app.getVersion(),platform:process.platform,arch:process.arch,packaged:app.isPackaged,portable,target:updateTarget,language:readAppLanguage(),directory:path.join(app.getPath('userData'),'updates'),getRelease:async force=>serverModule.checkUpdates(force,(await serverModule.maintenanceState()).settings.channel),quit:()=>{closeLocalServer();app.quit();},onChange:state=>mainWindow?.webContents.send('alm-update-state',state)};
  const interactive=app.isPackaged&&process.platform==='win32'&&process.arch==='x64'&&!portable&&!maintenanceMode&&!releaseSmoke&&!releaseMetadata.releaseCandidate;
  const updater=interactive?require('./lib/online-updater').create(updaterOptions,{
   offline:localOnly,backup:()=>serverModule.prepareUpdateBackup(),
   network:()=>require('./lib/os-maintenance').networkStatus(),
   freeze:busy=>{updateInProgress=busy;if(mainWindow&&!mainWindow.isDestroyed())mainWindow.setEnabled(!busy);}
  }):require('./lib/integrated-updater').createIntegratedUpdater(updaterOptions);
  appUpdater=updater;
  scheduler=require('./lib/os-maintenance').createScheduler({exe:process.env.APPIMAGE||process.execPath,packaged:app.isPackaged,userData:app.getPath('userData')});
  const maintenanceUpdateFor=engine=>async()=>{
    if(localOnly)return {ok:true,skipped:true,reason:'offline'};
    if(!updater.state().supported)return {ok:true,skipped:true,reason:'package-manager'};
    if(updater.state().phase==='ready')return {ok:true};
    const prefs=(await engine.maintenanceState()).settings;
    const release=await engine.checkUpdates(true,prefs.channel);
    if(release.error)return {ok:false,error:release.error};
    if(!release.available)return {ok:true};
    // Do not hold a utility RPC callback for the duration of a large download.
    (updater.prefetch?updater.prefetch():updater.download()).catch(error=>console.warn('[update]',error.message));
    return {ok:true,skipped:true,reason:'downloading'};
  };
  await serverModule.configureMaintenanceUpdate(maintenanceUpdateFor(serverModule));
  const savedMaintenance=await serverModule.maintenanceState();
  const registerStartupSchedule=()=>{if(savedMaintenance.settings.enabled&&scheduler.supported&&!releaseSmoke)scheduler.configure(true,{preserveDisabled:true}).catch(error=>console.warn('[schedule]',error.code||'ALM_SCHEDULE_FAILED'));};
  const trusted = event => {
    if (!validIpcSender(event, mainWindow, activeServerOrigin)) throw new Error("Untrusted IPC sender");
  };
  for(const channel of ['update-rendered','update-state','update-download','update-install','update-cancel'])ipcMain.removeHandler(channel);
  ipcMain.removeHandler('display-get');ipcMain.removeHandler('display-set');
  for(const channel of ['window-close','window-exit-fullscreen','window-minimize','window-toggle-maximize','window-state'])ipcMain.removeHandler(channel);
  for(const channel of ['maintenance-state','maintenance-config'])ipcMain.removeHandler(channel);
  ipcMain.handle('maintenance-state',async event=>{trusted(event);return {...await serverModule.maintenanceState(),schedulerSupported:scheduler.supported,schedulerState:await scheduler.status()};});
  ipcMain.handle('maintenance-config',async(event,input)=>{
    trusted(event);const normalized=require('./lib/maintenance').normalize(input),previous=(await serverModule.maintenanceState()).settings;
    if(scheduler.supported){try{await scheduler.configure(normalized.enabled);try{return {...await serverModule.configureMaintenance(normalized),schedulerSupported:true,schedulerState:await scheduler.status()};}catch(error){await scheduler.configure(previous.enabled);throw error;}}catch(error){const failure=require('./lib/os-maintenance').schedulerError(error);return {...await serverModule.maintenanceState(),ok:false,code:failure.code,hresult:failure.hresult,schedulerSupported:true,schedulerState:await scheduler.status()};}}
    // In source mode, automatic work runs only while the application is open.
    return {...await serverModule.configureMaintenance(normalized),schedulerSupported:false};
  });
  registerStartupSchedule();
  ipcMain.handle('window-close',event=>{trusted(event);mainWindow?.close();return true;});
  ipcMain.handle('window-exit-fullscreen',event=>{trusted(event);return applyDisplayPreferences({...readDisplayPreferences(),mode:'windowed'},true);});
  ipcMain.handle('window-minimize',event=>{trusted(event);if(mainWindow&&!mainWindow.isDestroyed())mainWindow.minimize();return windowState();});
  ipcMain.handle('window-state',event=>{trusted(event);return windowState();});
  ipcMain.handle('window-toggle-maximize',async event=>{trusted(event);const mode=mainWindow?.isFullScreen?.()||mainWindow?.isMaximized?.()?'windowed':'maximized';await applyDisplayPreferences({...readDisplayPreferences(),mode},true);return windowState();});
  ipcMain.handle('display-get',event=>{trusted(event);return readDisplayPreferences();});
  ipcMain.handle('display-set',(event,input)=>{trusted(event);return applyDisplayPreferences(input,true);});
  ipcMain.removeHandler('test-notification');
  ipcMain.handle('test-notification',async event=>{trusted(event);return serverModule.testNotification?serverModule.testNotification(showEpisodeNotification):showEpisodeNotification({title:'Anime Local Manager',episode:1,source:'ALM · Test'});});
  ipcMain.handle('update-rendered',event=>{
    trusted(event);
    episodeTarget=event.sender;dispatchEpisode();
    if(!restartNonce||!app.isPackaged||process.platform!=='win32'||!process.argv.includes('--updated'))return false;
    const ok=require('./lib/windows-update-launcher').confirmRestart(path.join(app.getPath('userData'),'updates'),restartNonce,app.getVersion());
    if(ok)restartNonce=null;
    return ok;
  });
  ipcMain.handle('update-state',event=>{trusted(event);return updater.state();});
  ipcMain.handle('update-download',event=>{trusted(event);if(localOnly)throw Error('ALM_LOCAL_ONLY');if(installRequest)throw Error('ALM_UPDATE_NOT_READY');return updater.download();});
  function prepareInstall(){
    if(updater.onExit){
      if(!updater.state().supported)throw Error('ALM_UPDATE_PACKAGE_MANAGER');
      return updater.install();
    }
    if(!updater.state().supported)throw Error('ALM_UPDATE_PACKAGE_MANAGER');return serverModule.prepareUpdateBackup().then(()=>updater.install());
  }
  ipcMain.handle('update-install',event=>{
    trusted(event);
    if(installRequest)return installRequest;
    if(updateInProgress)throw Error('ALM_UPDATE_NOT_READY');
    const state=updater.state();
    if(state.phase!=='ready'&&!(state.phase==='error'&&state.canRetry))throw Error('ALM_UPDATE_NOT_READY');
    installRequest=prepareInstall().finally(()=>{installRequest=null;});
    return installRequest;
  });
  ipcMain.handle('update-cancel',event=>{trusted(event);updater.cancel();return updater.state();});
  ipcMain.handle('clipboard-write', (event, value) => {
    trusted(event);
    if (typeof value !== 'string' || value.length > 100000) throw Error('INVALID_INPUT');
    clipboard.writeText(value);
    return true;
  });
  ipcMain.handle("get-language", event => { trusted(event); return readAppLanguage(); });
  ipcMain.handle("set-language", (event, value) => { trusted(event); return writeAppLanguage(value); });
  ipcMain.handle("get-system-locale", event => { trusted(event); return normalizeAppLanguage(app.getLocale()); });
  ipcMain.handle('input-focus',event=>{trusted(event);if(mainWindow&&!mainWindow.isDestroyed()&&mainWindow.isVisible()&&!mainWindow.isMinimized()){mainWindow.focus();mainWindow.webContents.focus();}return true;});
  // V2.2.0: one explicit native folder selection; only that selected folder
  // may be scanned, and only paths returned by this scan can be associated.
  const mediaStore=require('./lib/media-associations');
  const mediaStoreFile=path.join(app.getPath('userData'),'media-associations-v220.json');
  let mediaIndex=null,mediaScanning=false;
  const mediaLinks=()=>mediaStore.load(mediaStoreFile);
  function scanLinkRows(index,only=null){
    const rows=mediaLinks(),keys=new Map(rows.map(row=>[row.key,row])),paths=mediaStore.indexPaths(rows);
    const link=(file,i)=>{
      const linked=keys.get(mediaStore.key(index.root,file.relativePath))||paths.get(mediaStore.pathIdentity(index.root,file.relativePath));
      return {index:i,linkedMalId:linked?.malId||0,linkedKey:linked?.key||'',
        episodeGuess:linked?linked.episodeGuess:file.episodeGuess,seasonGuess:linked?linked.seasonGuess||0:file.seasonGuess,
        episodeEndGuess:linked?linked.episodeEndGuess||0:file.episodeEndGuess||0,
        wholeWork:linked?linked.wholeWork===true:file.wholeWork===true};
    };
    return only===null?index.files.map(link):[link(index.files[only],only)];
  }
  ipcMain.handle('media-summary',event=>{trusted(event);return mediaStore.summary(mediaStoreFile);});
  ipcMain.handle('media-saved',event=>{trusted(event);return mediaStore.list(mediaStoreFile);});
  ipcMain.handle('media-saved-for',(event,malId)=>{trusted(event);if(!Number.isSafeInteger(malId)||malId<1||malId>100000000)throw Error('ALM_SOURCE_INVALID');return mediaStore.list(mediaStoreFile).filter(row=>row.malId===malId);});
  ipcMain.handle('media-relabel-key',(event,malId,key,episode,season,expected)=>{
    trusted(event);if(mediaScanning)throw Error('ALM_MEDIA_SCAN_BUSY');
    return mediaStore.relabel(mediaStoreFile,malId,key,episode,season,expected);
  });
  ipcMain.handle('media-undo-relabel',(event,malId,key,token)=>{
    trusted(event);if(mediaScanning)throw Error('ALM_MEDIA_SCAN_BUSY');
    return mediaStore.undoRelabel(mediaStoreFile,malId,key,token);
  });
  let mediaChecking=false;
  ipcMain.handle('media-check-episodes',async(event,requests)=>{
    trusted(event);if(mediaChecking)return [];mediaChecking=true;
    try{return await mediaStore.availability(mediaStoreFile,requests);}finally{mediaChecking=false;}
  });
  ipcMain.handle('media-open-episode',async(event,malId,episode)=>{
    trusted(event);
    const located=await mediaStore.locate(mediaStoreFile,malId,episode);
    if(!located.ok)return located;
    const failure=await shell.openPath(located.absolutePath);
    return failure?{ok:false,code:'ALM_MEDIA_OPEN_FAILED'}:{ok:true,filename:located.filename};
  });
  // Direct association: only the path returned by the native picker is accepted.
  ipcMain.handle('media-select-one',async(event,malId,episode,season)=>{
    trusted(event);
    if(!Number.isSafeInteger(malId)||malId<1||malId>100000000||!Number.isSafeInteger(episode)||episode<0||episode>999||!Number.isSafeInteger(season)||season<0||season>99)throw Error('ALM_MEDIA_ASSOCIATION_INVALID');
    if(mediaScanning)throw Error('ALM_MEDIA_SCAN_BUSY');mediaScanning=true;
    try{
      const extensions=[...require('./lib/local-media-index').VIDEO_EXTENSIONS].map(ext=>ext.slice(1));
      let selected;try{selected=await dialog.showOpenDialog(mainWindow||undefined,{properties:['openFile'],filters:[{name:'Video',extensions}]});}finally{if(mainWindow&&!mainWindow.isDestroyed())focusMainWindow();}
      if(selected.canceled||selected.filePaths.length!==1)return {canceled:true};
      const full=selected.filePaths[0],root=path.dirname(full),filename=path.basename(full),fsp=require('node:fs/promises');
      if(!mediaStore.relativeIsSafe(filename))throw Error('ALM_MEDIA_ASSOCIATION_INVALID');
      const parent=await fsp.lstat(root),stat=await fsp.lstat(full);
      if(!parent.isDirectory()||parent.isSymbolicLink()||!stat.isFile()||stat.isSymbolicLink())throw Error('ALM_MEDIA_FILE_CHANGED');
      const actualRoot=await fsp.realpath(root),actual=await fsp.realpath(full);
      if(!mediaStore.contained(actualRoot,actual))throw Error('ALM_MEDIA_OUTSIDE_ROOT');
      const existing=mediaLinks();
      if(existing.some(row=>row.key===mediaStore.key(root,filename))||mediaStore.indexPaths(existing).has(mediaStore.pathIdentity(root,filename)))throw Error('ALM_MEDIA_FILE_ALREADY_LINKED');
      const result=mediaStore.record(mediaStoreFile,{root,relativePath:filename,filename,malId,episodeGuess:episode,seasonGuess:season,wholeWork:episode===0});
      return {canceled:false,...result};
    }finally{mediaScanning=false;}
  });
  ipcMain.handle('media-open-key',async(event,malId,key,expected)=>{
    trusted(event);const located=await mediaStore.locateKey(mediaStoreFile,malId,key,{expected});if(!located.ok)return located;
    const failure=await shell.openPath(located.absolutePath);return failure?{ok:false,code:'ALM_MEDIA_OPEN_FAILED'}:{ok:true};
  });
  ipcMain.handle('media-remove-key',(event,malId,key)=>{
    trusted(event);if(mediaScanning)throw Error('ALM_MEDIA_SCAN_BUSY');
    if(!mediaLinks().some(row=>row.malId===malId&&row.key===key))return false;
    return mediaStore.remove(mediaStoreFile,key);
  });
  const streamFile=path.join(app.getPath('userData'),'streaming-sources-v220.json');
  const sourcePrefs=require('./lib/viewing-source-preferences'),sourcePrefsFile=path.join(app.getPath('userData'),'viewing-source-prefs-v220.json');
  ipcMain.handle('source-overview',event=>{trusted(event);return sourcePrefs.overview(sourcePrefsFile,mediaStore.list(mediaStoreFile),streamStore.summary(streamFile));});
  ipcMain.handle('source-display-set',(event,display)=>{trusted(event);return sourcePrefs.setDisplay(sourcePrefsFile,display);});
  ipcMain.handle('source-favorite-set',(event,malId,kind,key)=>{trusted(event);return sourcePrefs.setFavorite(sourcePrefsFile,malId,kind,key,mediaStore.list(mediaStoreFile),streamStore.summary(streamFile));});
  ipcMain.handle('source-open-favorite',async(event,malId,episode,kind,key,season)=>{
    trusted(event);
    const f=sourcePrefs.resolveFavorite(sourcePrefsFile,malId,episode,kind,key,mediaStore.list(mediaStoreFile),streamStore.summary(streamFile));
    if(!f)return {ok:false,code:'ALM_SOURCE_FAVORITE_CHANGED'};
    if(f.kind==='local'){
      if(season!==undefined&&f.season!==season)return {ok:false,code:'ALM_SOURCE_FAVORITE_CHANGED'};
      const located=await mediaStore.locateKey(mediaStoreFile,malId,f.key);if(!located.ok)return located;
      const latest=sourcePrefs.resolveFavorite(sourcePrefsFile,malId,episode,kind,key,mediaStore.list(mediaStoreFile),[]);
      if(!latest||latest.season!==f.season)return {ok:false,code:'ALM_SOURCE_FAVORITE_CHANGED'};
      const failure=await shell.openPath(located.absolutePath);return failure?{ok:false,code:'ALM_MEDIA_OPEN_FAILED'}:{ok:true};
    }
    const row=streamStore.get(streamFile,malId,f.key);if(!row||row.episode!==0&&row.episode!==episode)return {ok:false,code:'ALM_SOURCE_FAVORITE_CHANGED'};
    await shell.openExternal(streamStore.validateUrl(row.url));return {ok:true};
  });
  ipcMain.handle('stream-list',(event,malId)=>{trusted(event);return streamStore.list(streamFile,malId);});
  ipcMain.handle('stream-put',(event,input)=>{trusted(event);return streamStore.put(streamFile,input);});
  ipcMain.handle('stream-remove',(event,malId,key)=>{trusted(event);return streamStore.remove(streamFile,malId,key);});
  ipcMain.handle('stream-open',async(event,malId,key)=>{
    trusted(event);const row=streamStore.get(streamFile,malId,key);if(!row)return {ok:false};
    await shell.openExternal(streamStore.validateUrl(row.url));return {ok:true};
  });
  ipcMain.handle('media-select-and-scan',async event=>{
    trusted(event);
    if(mediaScanning)throw Error('ALM_MEDIA_SCAN_BUSY');
    mediaScanning=true;
    try{
    let selection;
    try{selection=await dialog.showOpenDialog(mainWindow||undefined,{
      title:'ALM · Choisir le dossier des vidéos à inventorier',properties:['openDirectory']
    });}finally{if(mainWindow&&!mainWindow.isDestroyed())focusMainWindow();}
    if(selection.canceled||!selection.filePaths.length)return {canceled:true};
    mediaIndex=null;
    const root=selection.filePaths[0];
    const result=await require('./lib/local-media-index').scanLocalMedia(root,{maxResults:1000,maxDurationMs:15000,maxEntries:25000});
    mediaIndex={root,files:result.files,scanId:require('node:crypto').randomUUID(),receipts:new Map()};
    const links=scanLinkRows(mediaIndex);
    return {canceled:false,root,scanId:mediaIndex.scanId,summary:result.summary,files:result.files.map((file,index)=>({...file,...links[index]}))};
    }finally{mediaScanning=false;}
  });
  ipcMain.handle('media-refresh-scan-links',(event,scanId)=>{
    trusted(event);if(mediaScanning||!mediaIndex||scanId!==mediaIndex.scanId)throw Error('ALM_MEDIA_INDEX_INVALID');return scanLinkRows(mediaIndex);
  });
  ipcMain.handle('media-associate',async(event,index,malId,correction)=>{
    trusted(event);
    const currentIndex=mediaIndex;
    if(mediaScanning)throw Error('ALM_MEDIA_SCAN_BUSY');
    if(!currentIndex||correction?.scanId!==currentIndex.scanId||!Number.isSafeInteger(index)||index<0||index>=currentIndex.files.length)throw Error('ALM_MEDIA_INDEX_INVALID');
    const file=currentIndex.files[index];
    mediaScanning=true;
    try{
    const full=path.resolve(currentIndex.root,file.relativePath);
    const fstat=await require('node:fs/promises').lstat(full);
    if(!fstat.isFile()||fstat.isSymbolicLink())throw Error('ALM_MEDIA_FILE_CHANGED');
    const fsp=require('node:fs/promises');
    const rootStat=await fsp.lstat(currentIndex.root);
    if(!rootStat.isDirectory()||rootStat.isSymbolicLink())throw Error('ALM_MEDIA_ROOT_INVALID');
    const actualRoot=await fsp.realpath(currentIndex.root),actual=await fsp.realpath(full);
    if(mediaIndex!==currentIndex)throw Error('ALM_MEDIA_INDEX_INVALID');
    if(!mediaStore.contained(actualRoot,actual))throw Error('ALM_MEDIA_OUTSIDE_ROOT');
    const corrected=correction&&typeof correction==='object';
    const wholeWork=corrected&&correction.wholeWork===true;
    const episode=corrected?Number(correction.episode):file.episodeGuess;
    const season=corrected?Number(correction.season):file.seasonGuess;
    if(corrected&&(!Number.isSafeInteger(episode)||episode<(wholeWork?0:1)||episode>999||wholeWork&&episode!==0||!Number.isSafeInteger(season)||season<0||season>99))throw Error('ALM_MEDIA_ASSOCIATION_INVALID');
    const episodeEnd=corrected&&correction.episodeEnd!==undefined?correction.episodeEnd:(!wholeWork&&episode===file.episodeGuess?file.episodeEndGuess||0:0);
    if(!Number.isSafeInteger(episodeEnd)||episodeEnd<0||episodeEnd>999||wholeWork&&episodeEnd!==0||episodeEnd!==0&&(episodeEnd<episode||episodeEnd-episode>6))throw Error('ALM_MEDIA_ASSOCIATION_INVALID');
    const result=mediaStore.record(mediaStoreFile,{root:currentIndex.root,relativePath:file.relativePath,
      filename:file.filename,episodeGuess:episode,seasonGuess:season,episodeEndGuess:episodeEnd,wholeWork,malId},{newOnly:true});
    const receipt=require('node:crypto').randomUUID();
    currentIndex.receipts.set(index,{receipt,result});
    return {...result,receipt};
    }finally{mediaScanning=false;}
  });
  ipcMain.handle('media-undo-batch',(event,scanId,selection)=>{
    trusted(event);
    if(mediaScanning||!mediaIndex||scanId!==mediaIndex.scanId||!Array.isArray(selection)||!selection.length||selection.length>mediaIndex.files.length)throw Error('ALM_MEDIA_INDEX_INVALID');
    const entries=selection.map(item=>{
      const saved=mediaIndex.receipts.get(item?.index);
      if(!saved||saved.receipt!==item.receipt)throw Error('ALM_MEDIA_INDEX_INVALID');
      return saved.result;
    });
    const favorites=new Set(sourcePrefs.read(sourcePrefsFile).favorites.filter(f=>f.kind==='local').map(f=>f.key));
    if(!mediaStore.undoNewLinks(mediaStoreFile,entries,favorites))return {ok:false};
    for(const item of selection)mediaIndex.receipts.delete(item.index);
    return {ok:true};
  });
  ipcMain.handle('media-dissociate',async(event,index,scanId)=>{
    trusted(event);
    if(mediaScanning)throw Error('ALM_MEDIA_SCAN_BUSY');
    if(!mediaIndex||scanId!==mediaIndex.scanId||!Number.isSafeInteger(index)||index<0||index>=mediaIndex.files.length)throw Error('ALM_MEDIA_INDEX_INVALID');
    const linked=scanLinkRows(mediaIndex,index)[0];return linked?.linkedKey?mediaStore.remove(mediaStoreFile,linked.linkedKey):false;
  });
  ipcMain.handle("pick-folder", async event => {
    trusted(event);
    let result;try{result = await dialog.showOpenDialog(mainWindow || undefined, {
      properties: ["openDirectory"],
      title: "Choisir un dossier"
    });}finally{if(mainWindow&&!mainWindow.isDestroyed())focusMainWindow();}
    if (result.canceled || !result.filePaths.length) return "";
    return result.filePaths[0];
  });
  if(maintenanceMode){const outcome=await serverModule.runMaintenance();while(updater.state().phase==='downloading'||updater.state().phase==='checking')await new Promise(resolve=>setTimeout(resolve,500));if(maintenanceMode){if(!outcome||typeof outcome.tasks!=='object'||!outcome.reason&&Object.values(outcome.tasks).some(task=>task.phase==='error'&&task.lastAttempt>=outcome.lastRun)){await closeLocalServer();app.exit(1);}else app.quit();}}
  if(serverModule.remote&&!maintenanceMode&&!releaseSmoke){
    engineSupervisor=require('./lib/engine-supervisor').createEngineSupervisor({
      initial:serverModule,
      create:launchEngine,
      reconnect:async engine=>{
        const replacement=await engine.startServer(defaultPort);
        if(backupSecrets)await engine.configureBackupSecrets(backupSecrets);
        await engine.startReleaseNotifications(showEpisodeNotification);
        await engine.configureUpdateNotifications?.(showUpdateNotification);
        await engine.configureMaintenanceUpdate(maintenanceUpdateFor(engine));
        serverModule=engine;startServer=engine.startServer;server=replacement;shutdownPromise=null;
        activeServerOrigin=`http://127.0.0.1:${Number(replacement.almPort)}`;
        if(mainWindow&&!mainWindow.isDestroyed()){await mainWindow.loadURL(activeServerOrigin);focusMainWindow();}
        return replacement;
      },
      onFailure:async(information,controls)=>{
        const nativeMessage=options=>mainWindow&&!mainWindow.isDestroyed()?dialog.showMessageBox(mainWindow,options):dialog.showMessageBox(options);
        let failure=information;
        while(engineSupervisor){
          const words=require('./lib/engine-recovery-copy').copy(readAppLanguage()||normalizeAppLanguage(app.getLocale()));
          const state=controls.snapshot(),choices=[];
          if(failure.reason==='unresponsive')choices.push('wait');
          if(state.canRestart)choices.push('restart');
          choices.push('diagnostic','close');
          const chosen=await nativeMessage({type:'warning',title:words.title,
            message:words[failure.reason==='unresponsive'?'unresponsive':failure.reason==='restart-failed'?'failed':'stopped'],
            detail:words.notice+(state.canRestart?'':'\n\n'+words.limit),
            buttons:choices.map(key=>words[key]),defaultId:Math.max(0,choices.indexOf('restart')),cancelId:choices.indexOf('close'),noLink:true});
          if(!engineSupervisor)return;
          const action=choices[chosen.response];
          if(action==='wait'){controls.resume();return;}
          if(action==='diagnostic'){
            const current=controls.snapshot().diagnostics;
            await nativeMessage({type:'info',title:words.title,message:words.diagnostic,
              detail:String(current?.detail||failure.error||'ALM_ENGINE_STOPPED').slice(-16000),buttons:[words.back],noLink:true});
            continue;
          }
          if(action==='restart'){
            try{await controls.restart();return;}
            catch(error){failure={reason:'restart-failed',error:/^[A-Z0-9_]+$/.test(error.code||'')?error.code:'ALM_ENGINE_RESTART_FAILED'};continue;}
          }
          engineSupervisor.dispose();engineSupervisor=null;
          try{await controls.terminate();}catch{app.exit(1);return;}
          server=null;quitReady=true;app.quit();return;
        }
      }
    });
  }
  if(!maintenanceMode&&!mainWindow)createWindow();
  if (!maintenanceMode&&mainWindow && !mainWindow.isDestroyed()) {
    await mainWindow.loadURL(activeServerOrigin);
    focusMainWindow();
  }
}

// The Windows close button precedes before-quit. Keep the engine alive until
// the backup and native progress window are ready, including on automatic exit.
function deferQuitForUpdate(event){
  const state=appUpdater?.state();
  if(!state||state.phase==='installing')return false;
  if(installRequest||updateInProgress||appUpdater.busy?.()){event.preventDefault();return true;}
  if(maintenanceMode||skipExitInstall||!serverModule)return false;
  if(state.phase!=='ready'&&!appUpdater.onExit)return false;
  const saved=require('./lib/maintenance').normalize((()=>{
    try{return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'),'data','maintenance-settings.json'),'utf8'));}
    catch{return {};}
  })());
  if(!saved.enabled||!saved.installOnExit)return false;
  if(appUpdater.onExit){
    if(!mainWindow||mainWindow.isDestroyed()||!mainWindow.isVisible()||releaseSmoke)return false;
    const pending=appUpdater.onExit(saved);
    if(!pending)return false;
    event.preventDefault();
    skipExitInstall=true;
    pending.catch(error=>console.warn('[update] exit install',error.code||'ALM_UPDATE_FAILED'));
    return true;
  }
  if(saved.channel!=='beta'&&(state.prerelease||require('./lib/version-check').version(state.version)?.pre.length))return false;
  event.preventDefault();
  updateInProgress=true;
  const notify=next=>{
    if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send('alm-update-state',next);
  };
  notify({...state,phase:'preparing'});
  Promise.resolve().then(()=>serverModule.prepareUpdateBackup()).then(()=>appUpdater.install()).catch(error=>{
    updateInProgress=false;skipExitInstall=true;
    notify(appUpdater.state());
    console.error('[update]',error.message);
    if(!mainWindow||mainWindow.isDestroyed()){app.exit(1);return;}
    dialog.showErrorBox('Anime Local Manager',error.message);
  });
  return true;
}

let shutdownPromise=null, quitReady=false;
function closeLocalServer() {
  engineSupervisor?.dispose();engineSupervisor=null;
  if(serverModule?.remote){if(!shutdownPromise)shutdownPromise=serverModule.shutdown().then(()=>{serverModule.kill();server=null;});return shutdownPromise;}
  if (!server) return;
  if (!shutdownPromise) shutdownPromise = (async () => {
    await serverModule?.stopMaintenance?.();
    await serverModule?.closeCommunity?.();
    serverModule?.stopBackups?.();
    if (server.listening) await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections?.();
    });
    const db = require("./db");
    await db.whenReady();
    db.close();
    server = null;
  })();
  return shutdownPromise;
}

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance',async(_event,argv=[])=>{
    if(argv.includes('--maintenance'))return;
    if(maintenanceMode){maintenanceMode=false;if(activeServerOrigin){createWindow();await mainWindow.loadURL(activeServerOrigin);focusMainWindow();}}
    else focusMainWindow();
  });

  app.whenReady().then(async () => {
    if(releaseSmoke)require('./lib/release-smoke').checkpoint(releaseSmoke,'electron-ready');
    if (process.platform === "win32") app.setAppUserModelId("fr.gentilrobot.animelocalmanager");
    if(removeMaintenance){const removal=require('./lib/os-maintenance').createScheduler({exe:process.env.APPIMAGE||process.execPath,packaged:app.isPackaged,userData:app.getPath('userData')});await removal.configure(false);app.quit();return;}
    await startApplication();
    if(releaseSmoke){await require('./lib/release-smoke').executeReleaseSmoke({context:releaseSmoke,app,window:mainWindow,close:closeLocalServer});return;}

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        const serverPort = Number(server?.almPort || server?.address?.()?.port || defaultPort);
        createWindow(serverPort);
      } else {
        focusMainWindow();
      }
    });
  }).catch(error => {
    if(releaseSmoke){require('./lib/atomic-file').atomicJson(releaseSmoke.result,{schema:1,status:'failed',nonce:releaseSmoke.nonce,phase:releaseSmoke.phase,stage:releaseSmoke.stage,error:error.message});app.exit(1);return;}
    console.error("Démarrage impossible :", error);
    if(!maintenanceMode&&!removeMaintenance)dialog.showErrorBox("Anime Local Manager", `Impossible de démarrer l'application : ${error.message || error}`);
    if(maintenanceMode||removeMaintenance){closeLocalServer().finally(()=>app.exit(1));}else app.quit();
  });

  app.on("before-quit", event=>{
    if(deferQuitForUpdate(event))return;
    if(server&&!quitReady){event.preventDefault();closeLocalServer().then(()=>{quitReady=true;app.quit();}).catch(error=>{dialog.showErrorBox("Anime Local Manager", "Enregistrement final impossible : "+error.message);shutdownPromise=null;});}
    else closeLocalServer();
  });
  app.on("window-all-closed", () => {
    // Sur macOS, l'application reste active ; le serveur est conservé jusqu'à la
    // fermeture réelle. Sous Windows/Linux, tout est arrêté proprement.
    if (process.platform !== "darwin") {
      closeLocalServer();
      app.quit();
    }
  });
}
