// Pont sécurisé entre l'interface (React) et le processus principal.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  config: () => ipcRenderer.invoke('config:status'),
  listSources: () => ipcRenderer.invoke('sources:list'),
  prepareCapture: (id, q, direct) => ipcRenderer.invoke('capture:prepare', id, q, direct),
  releaseCapture: () => ipcRenderer.invoke('capture:release'),
  startAudio: () => ipcRenderer.invoke('audio:start'),
  stopAudio: () => ipcRenderer.invoke('audio:stop'),
  onAudio: cb => {
    const h = (_e, pcm) => cb(pcm);
    ipcRenderer.on('audio:pcm', h);
    return () => ipcRenderer.removeListener('audio:pcm', h);
  },
  createRoom: () => ipcRenderer.invoke('room:create'),
  allow: (room, who, on) => ipcRenderer.invoke('room:allow', room, who, on),
  createInvite: (room, pseudo) => ipcRenderer.invoke('invite:create', room, pseudo),
  openPreview: room => ipcRenderer.invoke('preview:open', room),
  shareStart: room => ipcRenderer.invoke('share:start', room),
  shareStop: () => ipcRenderer.invoke('share:stop'),
  discordStatus: () => ipcRenderer.invoke('discord:status'),
  discordConnect: url => ipcRenderer.invoke('discord:connect', url),
  discordForget: () => ipcRenderer.invoke('discord:forget'),
  canStream: ipcRenderer.sendSync('config:can-stream'),
  saveKeys: keys => ipcRenderer.invoke('config:keys', keys),
  updateGet: () => ipcRenderer.invoke('update:get'),
  updateLook: () => ipcRenderer.invoke('update:look'), // 'ready' | 'latest' | 'test' | 'error'
  marksOn: on => ipcRenderer.send('marks:on', on),
  mark: m => ipcRenderer.invoke('marks:show', m),
  onMark: cb => ipcRenderer.on('mark', (_e, m) => cb(m)),
  updateGo: () => ipcRenderer.invoke('update:go'),
  onUpdate: cb => ipcRenderer.on('update:state', (_e, v) => cb(v)),
  friends: () => ipcRenderer.invoke('friends:get'),
  friendsDo: (what, ...a) => ipcRenderer.invoke('friends:do', what, ...a), // activate, add, accept, remove, mute, set
  friendsBoot: on => ipcRenderer.invoke('friends:boot', on),
  inviteFriend: (id, room) => ipcRenderer.invoke('friends:invite', id, room),
  onFriends: (state, notice) => { ipcRenderer.on('friends:state', (_e, v) => state(v)); ipcRenderer.on('friends:notice', (_e, v) => notice(v)); },
  replyInvite: (ref, what) => ipcRenderer.send('popup:reply', ref, what), // 'big' | 'mini' | 'no' | 'hour'
  webOpen: (bounds, url) => ipcRenderer.send('web:open', bounds, url),
  webMove: bounds => ipcRenderer.send('web:move', bounds),
  webShow: v => ipcRenderer.send('web:show', v),
  webGo: what => ipcRenderer.send('web:go', what), // 'back' | 'forward' | une adresse
  webClose: from => ipcRenderer.send('web:close', from),
  onWeb: cb => { const h = (_e, what, v) => cb(what, v); ipcRenderer.on('web:event', h); return () => ipcRenderer.removeListener('web:event', h); },
  viewerHand: what => ipcRenderer.send('viewer:hand', what), // 'grab' | 'left' | 'right' | 'move' | 'drop'
  viewerMini: mini => ipcRenderer.send('viewer:mini', mini),
  windowDo: what => ipcRenderer.send('window:do', what), // 'min' | 'max' | 'close'
  onMaximized: cb => ipcRenderer.on('window:max', (_e, v) => cb(v)),
  copy: text => ipcRenderer.invoke('clipboard:write', text),
});
