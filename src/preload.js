const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('matchtag', {
  openVideo: () => ipcRenderer.invoke('dialog:openVideo'),
  saveSession: (sessionData) => ipcRenderer.invoke('file:saveSession', sessionData),
  // R2-A: defaultName is the renderer's suggested file name (export kind +
  // match metadata); main sanitizes it and falls back to 'match-events.csv'.
  exportCsv: (csvString, defaultName) => ipcRenderer.invoke('file:exportCsv', csvString, defaultName),
  // Season coach report (register P3 item 4d, phase 2 — PR #28): main shows
  // a save dialog, writes the self-contained report HTML, and opens it in
  // the default browser (exportDashboardPdf convention; the report's @page
  // A4 print CSS makes the browser's Ctrl+P the PDF step).
  exportReportHtml: (htmlString, defaultName) => ipcRenderer.invoke('file:exportReportHtml', htmlString, defaultName),
  // M4 (spec §17.2): the dashboard Export-PDF pathway — main shows a save
  // dialog, prints the open dashboard to PDF (printToPDF), writes the file,
  // and opens it in the system viewer. Payload: { suggestedName: string }.
  exportDashboardPdf: (payload) => ipcRenderer.invoke('file:exportDashboardPdf', payload),
  exportClipPlaylist: (data) => ipcRenderer.invoke('file:exportClipPlaylist', data),
  loadSession: () => ipcRenderer.invoke('file:loadSession'),
  loadMultipleSessions: () => ipcRenderer.invoke('file:loadMultipleSessions'),
  // One-click session archive (fresh-menu item 4, register SA,
  // PitchLog-SESSION-ARCHIVE-v1.0): one directory picker → a dated archive
  // folder → every loaded session file copied VERBATIM + a manifest
  // (main.js 'sessions:archive'; the copies are never re-serialized).
  // Payload: { files: [absolute source paths] } — the paths main itself
  // stamped on load. Result: { canceled: true } (silent by law) or
  // { canceled: false, dir, archived, failed, manifestError? }.
  archiveSessions: (payload) => ipcRenderer.invoke('sessions:archive', payload),
  loadSquad: () => ipcRenderer.invoke('squad:load'),
  saveSquad: (squad) => ipcRenderer.invoke('squad:save', squad),
  // R2-E Phase 3: the persistent global tag library (userData/tags.json) —
  // the app-scoped tag store, same bridge pattern as the squad roster.
  // tags:load returns null (no library yet), { tags } (success), or
  // { corrupt: true, path } (unreadable/invalid file, preserved as
  // tags.json.corrupt by the main process). tags:save returns
  // { ok, path? , error? } and writes atomically (see main.js).
  loadTagLibrary: () => ipcRenderer.invoke('tags:load'),
  saveTagLibrary: (tags) => ipcRenderer.invoke('tags:save', tags),
  detachVideo: (state) => ipcRenderer.invoke('video:detach', state),
  reattachVideo: () => ipcRenderer.invoke('video:reattach'),
  sendVideoCommand: (cmd) => ipcRenderer.send('video:command', cmd),
  onVideoState: (callback) => ipcRenderer.on('detach-video:state', (_event, state) => callback(state)),
  onVideoClosed: (callback) => ipcRenderer.on('detach-video:closed', () => callback()),
  // Autosave / recovery — see main.js for the file format and atomic-write logic.
  autosaveRead: () => ipcRenderer.invoke('autosave:read'),
  autosaveWrite: (data) => ipcRenderer.invoke('autosave:write', data),
  autosaveDelete: () => ipcRenderer.invoke('autosave:delete'),
  // Synchronous flush for the renderer's beforeunload handler — the write
  // completes before the call returns, so the window can close safely.
  autosaveFlushSync: (data) => ipcRenderer.sendSync('autosave:flush-sync', data),
  // R2-C-4 (F4): one-way bridge — the main process forwards OS power
  // lifecycle events (powerMonitor suspend/shutdown) as
  // 'autosave:flush-requested' so the renderer can run the EXISTING flush
  // path (the same semantics as beforeunload). The trigger set only
  // grows; no resume handling, no new save architecture.
  onAutosaveFlushRequested: (callback) => ipcRenderer.on('autosave:flush-requested', () => callback()),
  // Safe-close: main process intercepts the OS close and sends 'close:requested'
  // to the renderer; the renderer shows the unsaved-changes modal (if dirty)
  // and calls 'closeProceed' once the user has decided.
  onCloseRequested: (callback) => ipcRenderer.on('close:requested', () => callback()),
  closeProceed: () => ipcRenderer.send('close:proceed')
});
