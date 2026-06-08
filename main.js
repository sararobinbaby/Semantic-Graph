const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile, spawn } = require('child_process');
const readline = require('readline');
const SemanticGraphBuilder = require('./semgraphbuilder');

/* ---------------- GLOBAL WINDOWS ---------------- */

let splashWindow = null;
let homeWindow   = null;
let graphWindow  = null;
let docsWindow   = null;
let currentFilePath = null;

let liveLogStream = {
  child: null,
  builder: null,
  pythonExecutable: '',
  running: false,
  receivedEvents: 0,
  startedAt: 0,
  lastError: ''
};

// File payload to send once the graph window finishes loading
let pendingFilePayload = null;

if (process.platform === 'win32') {
  app.setAppUserModelId('com.agni.semgers');
}

/* ---------------- PATHS ---------------- */

function getUserDataFile(name) {
  return path.join(app.getPath('userData'), name);
}

/* ---------------- RECENT FILES ---------------- */

const RECENT_FILES_PATH = () => getUserDataFile('recent_files.json');
const MAX_RECENT = 12;

function readRecentFiles() {
  try {
    const p = RECENT_FILES_PATH();
    if (!fs.existsSync(p)) return [];
    return JSON.parse(fs.readFileSync(p, 'utf-8'));
  } catch { return []; }
}

function writeRecentFiles(list) {
  try { fs.writeFileSync(RECENT_FILES_PATH(), JSON.stringify(list, null, 2), 'utf-8'); } catch {}
}

function pushRecentFile(filePath) {
  let list = readRecentFiles();
  // Remove existing entry for this path
  list = list.filter(r => r.filePath !== filePath);
  list.unshift({ filePath, name: path.basename(filePath), timestamp: Date.now() });
  if (list.length > MAX_RECENT) list = list.slice(0, MAX_RECENT);
  writeRecentFiles(list);
  // Notify home window to refresh
  homeWindow?.webContents.send('recent-files-updated');
}

/* ---------------- SETTINGS ---------------- */

const SETTINGS_PATH = () => getUserDataFile('settings.json');

const DEFAULT_SETTINGS = {
  theme: 'dark',
  accentColor: '#00aaff',
  fontScale: 1.0,
  pythonPath: '',
  artifactsDir: '',
  modelTimeout: 120
};

function readSettings() {
  try {
    const p = SETTINGS_PATH();
    if (!fs.existsSync(p)) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(p, 'utf-8')) };
  } catch { return { ...DEFAULT_SETTINGS }; }
}

function writeSettings(data) {
  try { fs.writeFileSync(SETTINGS_PATH(), JSON.stringify(data, null, 2), 'utf-8'); } catch {}
}

/* ---------------- SPLASH ---------------- */

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 800,
    height: 600,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    backgroundColor: '#000',
    show: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  splashWindow.loadFile('splash/splash.html');

  splashWindow.on('closed', () => {
    splashWindow = null;
    if (homeWindow) homeWindow.show();
  });
}

/* ---------------- HOME ---------------- */

function createHomeWindow() {
  homeWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#111827',
    icon: path.join(__dirname, 'assets/logo.ico'),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  homeWindow.loadFile('home/home.html');

  homeWindow.on('closed', () => {
    homeWindow = null;
  });
}

/* ---------------- GRAPH EDITOR ---------------- */

function createGraphEditorWindow(filePayload = null) {
  if (graphWindow) {
    if (filePayload) {
      graphWindow.webContents.send('load-file', filePayload);
      pushRecentFile(filePayload.filePath);
      graphWindow.setTitle(`Graph Editor — ${path.basename(filePayload.filePath)}`);
    }
    graphWindow.focus();
    return;
  }

  graphWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: '#111827',
    icon: path.join(__dirname, 'assets/logo.png'),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  graphWindow.loadFile('semgrapheditor/index.html');
  createGraphMenu(graphWindow);

  // Once fully loaded, push pending file payload if any
  graphWindow.webContents.once('did-finish-load', () => {
    const payload = filePayload || pendingFilePayload;
    if (payload) {
      graphWindow.webContents.send('load-file', payload);
      graphWindow.setTitle(`Graph Editor — ${path.basename(payload.filePath)}`);
      pushRecentFile(payload.filePath);
      pendingFilePayload = null;
    }
  });

  graphWindow.on('close', (e) => {
    e.preventDefault();
    graphWindow.webContents.send('check-unsaved-changes');
  });

  graphWindow.on('closed', () => {
    stopLiveLogStream('graph_window_closed');
    graphWindow = null;
    Menu.setApplicationMenu(null);
  });
}

/* ---------------- DOCS WINDOW ---------------- */

function openDocsWindow() {
  if (docsWindow) { docsWindow.focus(); return; }

  docsWindow = new BrowserWindow({
    width: 1100,
    height: 820,
    minWidth: 700,
    minHeight: 500,
    title: 'SEM-GERS Documentation',
    backgroundColor: '#020810',
    icon: path.join(__dirname, 'assets/logo.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  docsWindow.loadFile('docs/documentation.html');
  docsWindow.setMenu(null);

  docsWindow.on('closed', () => { docsWindow = null; });
}

/* ---------------- MENU (GRAPH ONLY) ---------------- */

function createGraphMenu(graphW) {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Import / Open...',
          accelerator: 'CmdOrCtrl+I',
          click: () => graphW.webContents.send('menu-import')
        },
        { type: 'separator' },
        {
          label: 'Save',
          accelerator: 'CmdOrCtrl+S',
          click: () => graphW.webContents.send('menu-save')
        },
        {
          label: 'Save As...',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => graphW.webContents.send('menu-save-as')
        },
        { type: 'separator' },
        {
          label: 'Export as PNG...',
          accelerator: 'CmdOrCtrl+E',
          click: () => graphW.webContents.send('menu-export-png')
        },
        { type: 'separator' },
        {
          label: 'View Graph JSON',
          click: () => graphW.webContents.send('menu-view-json')
        },
        { type: 'separator' },
        {
          label: 'Exit',
          accelerator: 'CmdOrCtrl+Q',
          click: () => app.quit()
        }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        {
          label: 'Undo',
          accelerator: 'CmdOrCtrl+Z',
          click: () => graphW.webContents.send('menu-undo')
        },
        {
          label: 'Redo',
          accelerator: 'CmdOrCtrl+Y',
          click: () => graphW.webContents.send('menu-redo')
        },
        { type: 'separator' },
        {
          label: 'Clear Screen',
          click: () => graphW.webContents.send('menu-clear')
        }
      ]
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Zoom In',
          accelerator: 'CmdOrCtrl+Plus',
          click: () => graphW.webContents.send('menu-zoom-in')
        },
        {
          label: 'Zoom Out',
          accelerator: 'CmdOrCtrl+-',
          click: () => graphW.webContents.send('menu-zoom-out')
        },
        {
          label: 'Reset Zoom',
          accelerator: 'CmdOrCtrl+0',
          click: () => graphW.webContents.send('menu-zoom-reset')
        },
        { type: 'separator' },
        {
          label: 'Toggle Theme',
          accelerator: 'CmdOrCtrl+T',
          click: () => graphW.webContents.send('menu-toggle-theme')
        }
      ]
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Usage Instructions',
          click: () => graphW.webContents.send('menu-help')
        },
        {
          label: 'Documentation',
          click: () => openDocsWindow()
        },
        { type: 'separator' },
        {
          label: 'About',
          click: () =>
            dialog.showMessageBox({
              type: 'info',
              title: 'About SEM-GERS',
              message: 'SEM-GERS v0.1.0',
              detail: 'Semantic Graph Editor for Threat Analysis\nPowered by BiLSTM neural network.\n\n© 2024 AGNI Project'
            })
        }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  graphW.setMenu(menu);
}

/* ======================================================
   IPC HANDLERS
====================================================== */

/* ── Home → Graph editor (new empty graph) ── */
ipcMain.on('open-graph-editor', () => {
  createGraphEditorWindow();
});

/* ── Home → Graph editor via file dialog ── */
ipcMain.handle('dialog-open-case-from-home', async () => {
  const result = await dialog.showOpenDialog(homeWindow, {
    title: 'Open Case File',
    properties: ['openFile'],
    filters: [
      { name: 'Graph Files', extensions: ['gph', 'json'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });

  if (result.canceled || result.filePaths.length === 0) return null;
  const filePath = result.filePaths[0];
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    return { filePath, content };
  } catch (err) {
    return { error: `Cannot read file: ${err.message}` };
  }
});

/* ── Home → Open a specific file in graph editor ── */
ipcMain.on('open-case-file', (e, filePath) => {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const payload = { filePath, content };
    createGraphEditorWindow(payload);
  } catch (err) {
    dialog.showErrorBox('Cannot Open File', `Failed to read:\n${filePath}\n\n${err.message}`);
  }
});

/* ── Recent Files ── */
ipcMain.handle('get-recent-files', () => readRecentFiles());
ipcMain.handle('add-recent-file', (e, filePath) => {
  pushRecentFile(filePath);
  return readRecentFiles();
});
ipcMain.handle('remove-recent-file', (e, filePath) => {
  let list = readRecentFiles().filter(r => r.filePath !== filePath);
  writeRecentFiles(list);
  return list;
});
ipcMain.handle('clear-recent-files', () => {
  writeRecentFiles([]);
  return [];
});

/* ── Settings ── */
ipcMain.handle('get-settings', () => readSettings());
ipcMain.handle('save-settings', (e, data) => {
  writeSettings(data);
  return true;
});

/* ── Path pickers (used in settings) ── */
ipcMain.handle('pick-directory', async () => {
  const result = await dialog.showOpenDialog(homeWindow, {
    title: 'Select Directory',
    properties: ['openDirectory']
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('pick-executable', async () => {
  const result = await dialog.showOpenDialog(homeWindow, {
    title: 'Select Python Executable',
    properties: ['openFile'],
    filters: [
      { name: 'Executable', extensions: ['exe', ''] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });
  return result.canceled ? null : result.filePaths[0];
});

/* ── Documentation ── */
ipcMain.on('open-docs', () => openDocsWindow());

/* ── Splash done ── */
ipcMain.on('splash-finished', () => {
  splashWindow?.close();
});

/* ── Graph editor file dialogs ── */
ipcMain.handle('dialog-open-file', async () => {
  const result = await dialog.showOpenDialog(graphWindow, {
    properties: ['openFile'],
    filters: [
      { name: 'Graph Files', extensions: ['gph', 'json'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });

  if (!result.canceled && result.filePaths.length > 0) {
    const filePath = result.filePaths[0];
    const content = fs.readFileSync(filePath, 'utf-8');
    currentFilePath = filePath;
    graphWindow.setTitle(`Graph Editor — ${path.basename(filePath)}`);
    pushRecentFile(filePath);
    return { filePath, content };
  }
  return null;
});

ipcMain.handle('dialog-open-sequence-file', async () => {
  const result = await dialog.showOpenDialog(graphWindow, {
    properties: ['openFile'],
    filters: [
      { name: 'JSON Files', extensions: ['json'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });

  if (result.canceled || result.filePaths.length === 0) return null;
  return { filePath: result.filePaths[0] };
});

ipcMain.handle('dialog-save-file', async (e, content, saveAs = false) => {
  let filePath = currentFilePath;

  if (!filePath || saveAs) {
    const result = await dialog.showSaveDialog(graphWindow, {
      defaultPath: filePath || 'graph.gph',
      filters: [
        { name: 'Graph Files', extensions: ['gph'] },
        { name: 'JSON Files', extensions: ['json'] }
      ]
    });

    if (result.canceled) return null;
    filePath = result.filePath;
  }

  fs.writeFileSync(filePath, content, 'utf-8');
  currentFilePath = filePath;
  graphWindow.setTitle(`Graph Editor — ${path.basename(filePath)}`);
  pushRecentFile(filePath);
  return filePath;
});

ipcMain.handle('dialog-save-png', async () => {
  const result = await dialog.showSaveDialog(graphWindow, {
    defaultPath: 'graph.png',
    filters: [{ name: 'PNG Image', extensions: ['png'] }]
  });

  return result.canceled ? null : result.filePath;
});

ipcMain.handle('dialog-confirm', async (e, message, title = 'Confirm') => {
  const win = graphWindow || homeWindow;
  const result = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Yes', 'No'],
    defaultId: 0,
    title,
    message
  });
  return result.response === 0;
});

/* ── Graph title update ── */
ipcMain.on('force-close', () => graphWindow?.destroy());
ipcMain.on('update-title', (e, title) => graphWindow?.setTitle(title));

/* ======================================================
   PYTHON HELPERS
====================================================== */

function uniqueValues(values) {
  return Array.from(new Set(values.filter(Boolean)));
}

function getPythonCandidates() {
  const settings = readSettings();
  const projectVenvPython = path.join(__dirname, 'lstm-model', '.venv', 'Scripts', 'python.exe');
  return uniqueValues([
    settings.pythonPath && fs.existsSync(settings.pythonPath) ? settings.pythonPath : null,
    fs.existsSync(projectVenvPython) ? projectVenvPython : null,
    'python',
    'py'
  ]);
}

function getLiveLogStatus(reason = '') {
  return {
    running: liveLogStream.running,
    pythonExecutable: liveLogStream.pythonExecutable || '',
    receivedEvents: liveLogStream.receivedEvents,
    startedAt: liveLogStream.startedAt,
    lastError: liveLogStream.lastError || '',
    reason
  };
}

function emitLiveLogStatus(reason = '') {
  if (graphWindow && !graphWindow.isDestroyed()) {
    graphWindow.webContents.send('logs:status', getLiveLogStatus(reason));
  }
}

function stopLiveLogStream(reason = 'stopped') {
  const child = liveLogStream.child;
  if (liveLogStream.readline) {
    try { liveLogStream.readline.close(); } catch {}
  }

  liveLogStream.running = false;
  liveLogStream.child = null;
  liveLogStream.readline = null;
  liveLogStream.builder = null;
  liveLogStream.pythonExecutable = '';

  if (child && !child.killed) {
    try { child.kill(); } catch {}
  }

  emitLiveLogStatus(reason);
}

async function waitForStreamStart(child) {
  await new Promise((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      child.removeListener('error', onError);
      child.removeListener('exit', onExit);
      child.stdout?.removeListener('data', onData);
    };

    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn(value);
    };

    const onError = (err) => settle(reject, err);
    const onExit = (code, signal) => {
      settle(reject, new Error(`Stream process exited during startup (code=${code}, signal=${signal})`));
    };
    const onData = () => settle(resolve);

    const timer = setTimeout(() => settle(resolve), 1500);

    child.once('error', onError);
    child.once('exit', onExit);
    child.stdout?.once('data', onData);
  });
}

async function spawnLiveLogGenerator(intervalMs, maxEvents = 0) {
  const generatorPath = path.join(__dirname, 'lstm-model', 'log-generator.py');
  if (!fs.existsSync(generatorPath)) {
    throw new Error(`Log generator not found: ${generatorPath}`);
  }

  const streamArgs = [
    generatorPath,
    '--stream',
    '--interval-ms',
    String(intervalMs),
    '--max-events',
    String(Math.max(0, Number(maxEvents) || 0))
  ];

  const spawnOptions = {
    cwd: path.join(__dirname, 'lstm-model'),
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  };

  const candidates = getPythonCandidates();
  let lastError = null;

  for (const candidate of candidates) {
    const args = candidate === 'py' ? ['-3', ...streamArgs] : streamArgs;
    let child = null;
    try {
      child = spawn(candidate, args, spawnOptions);
      await waitForStreamStart(child);
      return { child, executable: candidate };
    } catch (err) {
      lastError = err;
      try { child?.kill(); } catch {}
    }
  }

  throw new Error(`Failed to start live log stream. ${String(lastError?.message || lastError || 'No Python executable available.')}`);
}

ipcMain.handle('logs:get-status', async () => getLiveLogStatus('status_check'));

ipcMain.handle('logs:start-reading', async (e, options = {}) => {
  if (liveLogStream.running && liveLogStream.child) {
    return getLiveLogStatus('already_running');
  }
  if (!graphWindow || graphWindow.isDestroyed()) {
    throw new Error('Graph editor is not open. Start a new investigation first.');
  }

  const intervalMs = Math.max(100, Number(options.intervalMs) || 900);
  const maxEvents = Math.max(0, Number(options.maxEvents) || 0);

  liveLogStream.receivedEvents = 0;
  liveLogStream.lastError = '';
  liveLogStream.startedAt = Date.now();
  liveLogStream.builder = new SemanticGraphBuilder();

  const { child, executable } = await spawnLiveLogGenerator(intervalMs, maxEvents);

  liveLogStream.child = child;
  liveLogStream.pythonExecutable = executable;
  liveLogStream.running = true;

  const rl = readline.createInterface({ input: child.stdout });
  liveLogStream.readline = rl;

  rl.on('line', (line) => {
    const trimmed = String(line || '').trim();
    if (!trimmed || !liveLogStream.running || !liveLogStream.builder) return;

    try {
      const rawEvent = JSON.parse(trimmed);
      const processed = liveLogStream.builder.processRawEvent(rawEvent);
      liveLogStream.receivedEvents += 1;

      if (processed?.delta && graphWindow && !graphWindow.isDestroyed()) {
        if ((processed.delta.nodes?.length || 0) > 0 || (processed.delta.edges?.length || 0) > 0) {
          graphWindow.webContents.send('logs:semantic-delta', processed.delta);
        }
      }

      if (liveLogStream.receivedEvents % 10 === 0) {
        emitLiveLogStatus('streaming');
      }
    } catch (err) {
      liveLogStream.lastError = `Stream parse error: ${String(err.message || err)}`;
      emitLiveLogStatus('parse_error');
    }
  });

  child.stderr?.on('data', (chunk) => {
    const msg = String(chunk || '').trim();
    if (!msg) return;
    liveLogStream.lastError = msg;
    emitLiveLogStatus('stderr');
  });

  child.on('exit', (code, signal) => {
    if (liveLogStream.child !== child) return;

    const reason = code === 0 ? 'stream_completed' : `stream_exited_${code ?? signal}`;
    liveLogStream.running = false;
    liveLogStream.child = null;
    if (liveLogStream.readline) {
      try { liveLogStream.readline.close(); } catch {}
      liveLogStream.readline = null;
    }
    if (code !== 0 && !liveLogStream.lastError) {
      liveLogStream.lastError = `Stream process exited unexpectedly (code=${code}, signal=${signal})`;
    }
    emitLiveLogStatus(reason);
  });

  emitLiveLogStatus('started');
  return getLiveLogStatus('started');
});

ipcMain.handle('logs:stop-reading', async () => {
  stopLiveLogStream('stopped_by_user');
  return getLiveLogStatus('stopped_by_user');
});

function resolveArtifactsDir() {
  const settings = readSettings();
  if (settings.artifactsDir && fs.existsSync(settings.artifactsDir)) {
    return settings.artifactsDir;
  }

  const production = path.join(__dirname, 'lstm-model', 'artifacts_production');
  if (fs.existsSync(production)) return production;

  const preferred = path.join(__dirname, 'lstm-model', 'artifacts_bilstm');
  if (fs.existsSync(preferred)) return preferred;

  const fallback = path.join(__dirname, 'lstm-model', 'artifacts_smoke');
  if (fs.existsSync(fallback)) return fallback;

  throw new Error('No artifacts directory found. Expected lstm-model/artifacts_production, lstm-model/artifacts_bilstm, or lstm-model/artifacts_smoke. Configure the path in Settings.');
}

function getModelTimeout() {
  const settings = readSettings();
  const t = Number(settings.modelTimeout);
  return Number.isFinite(t) && t > 0 ? t * 1000 : 120000;
}

function execFileAsync(file, args, options) {
  return new Promise((resolve, reject) => {
    execFile(file, args, options, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

ipcMain.handle('run-bilstm-model', async (e, sequenceFilePath) => {
  if (!sequenceFilePath) throw new Error('No sequence file was provided.');
  if (!fs.existsSync(sequenceFilePath)) throw new Error(`Sequence file not found: ${sequenceFilePath}`);

  const predictorPath = path.join(__dirname, 'lstm-model', 'predict_bilstm.py');
  if (!fs.existsSync(predictorPath)) throw new Error(`Predictor script not found: ${predictorPath}`);

  const artifactsDir = resolveArtifactsDir();
  const outputGraphPath = path.join(app.getPath('temp'), `semgers_bilstm_graph_${Date.now()}.json`);

  const args = [
    predictorPath,
    '--sequence-file', sequenceFilePath,
    '--artifacts-dir', artifactsDir,
    '--output-graph', outputGraphPath,
    '--pretty'
  ];

  const runOptions = {
    cwd: path.join(__dirname, 'lstm-model'),
    windowsHide: true,
    timeout: getModelTimeout()
  };

  const candidates = getPythonCandidates();
  let lastError = null, lastStdout = '', usedPython = '';

  for (const candidate of candidates) {
    try {
      const execArgs = candidate === 'py' ? ['-3', ...args] : args;
      const result = await execFileAsync(candidate, execArgs, runOptions);
      lastStdout = result.stdout;
      usedPython = candidate;
      lastError = null;
      break;
    } catch (err) { lastError = err; }
  }

  if (lastError) {
    const details = String(lastError.stderr || lastError.stdout || lastError.message).trim();
    throw new Error(`Model execution failed: ${details}`);
  }

  if (!fs.existsSync(outputGraphPath)) throw new Error('Model run completed but no graph output file was created.');

  let graphPayload;
  try {
    const rawGraph = fs.readFileSync(outputGraphPath, 'utf-8');
    graphPayload = JSON.parse(rawGraph);
  } catch (err) {
    throw new Error(`Failed to parse generated graph JSON: ${err.message}`);
  } finally {
    try { fs.unlinkSync(outputGraphPath); } catch {}
  }

  if (!graphPayload || !Array.isArray(graphPayload.nodes) || !Array.isArray(graphPayload.edges)) {
    throw new Error('Generated graph payload is invalid. Expected { nodes: [], edges: [] }.');
  }

  let prediction = graphPayload.prediction;
  if (!prediction) {
    try { prediction = JSON.parse(String(lastStdout || '{}')); } catch { prediction = null; }
  }

  return { graph: graphPayload, prediction, sequenceFilePath, pythonExecutable: usedPython };
});

ipcMain.handle('run-analyst-path', async (e, sequenceArray) => {
  if (!sequenceArray || !Array.isArray(sequenceArray) || sequenceArray.length === 0) {
    throw new Error('Sequence array is empty or invalid.');
  }

  const predictorPath = path.join(__dirname, 'lstm-model', 'predict_bilstm.py');
  if (!fs.existsSync(predictorPath)) throw new Error(`Predictor script not found: ${predictorPath}`);

  const artifactsDir = resolveArtifactsDir();
  const tempSequencePath = path.join(app.getPath('temp'), `semgers_analyst_${Date.now()}.json`);
  fs.writeFileSync(tempSequencePath, JSON.stringify(sequenceArray), 'utf-8');

  const args = [
    predictorPath,
    '--sequence-file', tempSequencePath,
    '--artifacts-dir', artifactsDir,
    '--pretty'
  ];

  const runOptions = {
    cwd: path.join(__dirname, 'lstm-model'),
    windowsHide: true,
    timeout: getModelTimeout()
  };

  const candidates = getPythonCandidates();
  let lastError = null, lastStdout = '';

  for (const candidate of candidates) {
    try {
      const execArgs = candidate === 'py' ? ['-3', ...args] : args;
      const result = await execFileAsync(candidate, execArgs, runOptions);
      lastStdout = result.stdout;
      lastError = null;
      break;
    } catch (err) { lastError = err; }
  }

  try { if (fs.existsSync(tempSequencePath)) fs.unlinkSync(tempSequencePath); } catch {}

  if (lastError) {
    const details = String(lastError.stderr || lastError.stdout || lastError.message).trim();
    throw new Error(`Analysis execution failed: ${details}`);
  }

  try {
    return JSON.parse(lastStdout);
  } catch (err) {
    throw new Error(`Failed to parse prediction output: ${err.message}. Output was: ${lastStdout}`);
  }
});

/* ======================================================
   APP LIFECYCLE
====================================================== */

app.whenReady().then(() => {
  createSplashWindow();
  createHomeWindow();
});

app.on('window-all-closed', () => {
  stopLiveLogStream('all_windows_closed');
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (!homeWindow && !graphWindow) createHomeWindow();
});
