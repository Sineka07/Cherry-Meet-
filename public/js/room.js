// ─── Cherry Meet — Room JS (WebRTC + Socket.io) ────────────

const socket = io();
const roomId = window.location.pathname.split('/').pop();

// ── State ──
let localStream       = null;
let screenStream      = null;
let peers             = {};        // { socketId: RTCPeerConnection }
let userName          = '';
let micEnabled        = true;
let camEnabled        = true;
let screenSharing     = false;
let sidePanelVisible  = true;
let callStartTime     = null;
let timerInterval     = null;

// ── ICE Servers (STUN) ──
const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

// ═══════════════════════════════════════════════════════════
//  INIT
// ═══════════════════════════════════════════════════════════
window.addEventListener('DOMContentLoaded', async () => {
  spawnRoomPetals();
  document.getElementById('display-room-id').textContent = roomId;

  // Get user info
  const saved = localStorage.getItem('cm_user');
  if (saved) {
    const u = JSON.parse(saved);
    userName = u.name;
    document.getElementById('modal-name').value = userName;
  }

  // Preview camera in modal
  try {
    const preview = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    document.getElementById('preview-video').srcObject = preview;
  } catch { /* camera not available for preview */ }

  document.getElementById('name-modal').style.display = 'flex';
  updateGrid();
  setupWhiteboard();
  setupDragDrop();
});

// ── Join with name ──
async function joinWithName() {
  const input = document.getElementById('modal-name').value.trim();
  if (!input) { showToast('Enter your name'); return; }
  userName = input;

  // Stop preview
  const previewVideo = document.getElementById('preview-video');
  if (previewVideo.srcObject) previewVideo.srcObject.getTracks().forEach(t => t.stop());

  document.getElementById('name-modal').style.display = 'none';
  document.getElementById('local-name').textContent = userName;

  // Get media
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
  } catch {
    showToast('Camera/mic not found — joining audio only');
    try { localStream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { localStream = new MediaStream(); }
  }

  document.getElementById('local-video').srcObject = localStream;
  updateGrid();

  socket.emit('join-room', { roomId, userName });
  startTimer();
  updatePeopleList();
}

// ═══════════════════════════════════════════════════════════
//  SOCKET EVENTS
// ═══════════════════════════════════════════════════════════

// Existing users in room → call them
socket.on('existing-users', ({ users }) => {
  Object.keys(users).forEach(socketId => {
    if (socketId !== socket.id) callUser(socketId, users[socketId].name);
  });
  updatePeopleList(users);
});

// New user joined → wait for their offer
socket.on('user-joined', ({ socketId, userName: name, users }) => {
  showToast(`🌸 ${name} joined`);
  updatePeopleList(users);
  updateParticipantCount(Object.keys(users).length);
});

// Receive offer
socket.on('offer', async ({ offer, from, userName: name }) => {
  const pc = createPeerConnection(from, name);
  await pc.setRemoteDescription(new RTCSessionDescription(offer));
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  socket.emit('answer', { answer, to: from, from: socket.id });
});

// Receive answer
socket.on('answer', async ({ answer, from }) => {
  if (peers[from]) {
    await peers[from].setRemoteDescription(new RTCSessionDescription(answer));
  }
});

// ICE candidate
socket.on('ice-candidate', async ({ candidate, from }) => {
  if (peers[from] && candidate) {
    try { await peers[from].addIceCandidate(new RTCIceCandidate(candidate)); } catch {}
  }
});

// User left
socket.on('user-left', ({ socketId, userName: name }) => {
  showToast(`${name} left`);
  removeTile(socketId);
  if (peers[socketId]) { peers[socketId].close(); delete peers[socketId]; }
  updateGrid();
});

// Toggle events from others
socket.on('user-toggle-video', ({ socketId, enabled }) => {
  const tile = document.getElementById(`tile-${socketId}`);
  if (tile) tile.querySelector('video').style.visibility = enabled ? 'visible' : 'hidden';
  updateAvatarVisibility(socketId, !enabled);
});
socket.on('user-toggle-audio', ({ socketId, enabled }) => {
  const badge = document.getElementById(`audio-badge-${socketId}`);
  if (badge) badge.textContent = enabled ? '🎤' : '🔇';
});

// Screen share
socket.on('user-screen-share', ({ socketId, sharing }) => {
  if (sharing) showToast('🖥️ Someone is sharing their screen');
});

// Chat
socket.on('chat-message', ({ message, userName: name, time, socketId }) => {
  addChatBubble(message, name, time, socketId === socket.id);
});

// File shared
socket.on('file-shared', ({ fileName, fileUrl, fileSize, userName: name }) => {
  addSharedFile(fileName, fileUrl, fileSize, name);
  showToast(`📁 ${name} shared "${fileName}"`);
  // Notify in chat
  addChatBubble(`📎 Shared a file: ${fileName}`, name, now(), false);
});

// Whiteboard
socket.on('whiteboard-draw', (data) => {
  drawOnCanvas(data, false);
});
socket.on('whiteboard-clear', () => {
  const canvas = document.getElementById('whiteboard');
  canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
});

// ═══════════════════════════════════════════════════════════
//  WebRTC HELPERS
// ═══════════════════════════════════════════════════════════

function createPeerConnection(socketId, name) {
  const pc = new RTCPeerConnection(RTC_CONFIG);
  peers[socketId] = pc;

  // Add local tracks
  localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

  // ICE
  pc.onicecandidate = ({ candidate }) => {
    if (candidate) socket.emit('ice-candidate', { candidate, to: socketId, from: socket.id });
  };

  // Remote stream → add tile
  pc.ontrack = ({ streams }) => {
    if (!document.getElementById(`tile-${socketId}`)) {
      addRemoteTile(socketId, name, streams[0]);
    } else {
      document.getElementById(`video-${socketId}`).srcObject = streams[0];
    }
    updateGrid();
  };

  pc.onconnectionstatechange = () => {
    if (['disconnected','failed','closed'].includes(pc.connectionState)) {
      removeTile(socketId); delete peers[socketId]; updateGrid();
    }
  };

  return pc;
}

async function callUser(socketId, name) {
  const pc     = createPeerConnection(socketId, name);
  const offer  = await pc.createOffer();
  await pc.setLocalDescription(offer);
  socket.emit('offer', { offer, to: socketId, from: socket.id, userName });
}

// ─── Video Tiles ───────────────────────────────────────────

function addRemoteTile(socketId, name, stream) {
  const grid = document.getElementById('video-grid');
  const tile = document.createElement('div');
  tile.className = 'video-tile';
  tile.id = `tile-${socketId}`;
  tile.innerHTML = `
    <video id="video-${socketId}" autoplay playsinline></video>
    <div class="tile-avatar" id="avatar-${socketId}" style="display:none;">
      <div class="avatar-circle">${name[0].toUpperCase()}</div>
    </div>
    <div class="tile-overlay">
      <span class="tile-name">${name}</span>
      <div class="tile-badges">
        <span class="badge" id="audio-badge-${socketId}">🎤</span>
      </div>
    </div>
    <div class="tile-bloom"></div>
  `;
  grid.appendChild(tile);
  document.getElementById(`video-${socketId}`).srcObject = stream;

  // People list
  addPersonToList(socketId, name);
}

function removeTile(socketId) {
  const tile = document.getElementById(`tile-${socketId}`);
  if (tile) tile.remove();
  const person = document.getElementById(`person-${socketId}`);
  if (person) person.remove();
}

function updateAvatarVisibility(socketId, showAvatar) {
  const av  = document.getElementById(`avatar-${socketId}`);
  const vid = document.getElementById(`video-${socketId}`);
  if (av)  av.style.display  = showAvatar  ? 'flex' : 'none';
  if (vid) vid.style.display = !showAvatar ? 'block' : 'none';
}

function updateGrid() {
  const grid  = document.getElementById('video-grid');
  const count = grid.children.length;
  grid.className = 'video-grid participants-' + Math.min(count, 6);
  document.getElementById('participant-count').textContent = count;
}

// ═══════════════════════════════════════════════════════════
//  CONTROLS
// ═══════════════════════════════════════════════════════════

function toggleMic() {
  micEnabled = !micEnabled;
  localStream.getAudioTracks().forEach(t => t.enabled = micEnabled);
  const btn = document.getElementById('btn-mic');
  btn.classList.toggle('off', !micEnabled);
  btn.querySelector('.ctrl-icon').textContent = micEnabled ? '🎤' : '🔇';
  btn.querySelector('.ctrl-label').textContent = micEnabled ? 'Mute' : 'Unmute';
  document.getElementById('local-audio-badge').textContent = micEnabled ? '🎤' : '🔇';
  socket.emit('toggle-audio', { roomId, enabled: micEnabled });
}

function toggleCamera() {
  camEnabled = !camEnabled;
  localStream.getVideoTracks().forEach(t => t.enabled = camEnabled);
  const btn = document.getElementById('btn-cam');
  btn.classList.toggle('off', !camEnabled);
  btn.querySelector('.ctrl-icon').textContent = camEnabled ? '📹' : '📷';
  btn.querySelector('.ctrl-label').textContent = camEnabled ? 'Stop Video' : 'Start Video';
  updateAvatarVisibility('local', !camEnabled); // show avatar on local tile
  socket.emit('toggle-video', { roomId, enabled: camEnabled });
}

async function toggleScreenShare() {
  if (!screenSharing) {
    try {
      screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      screenSharing = true;

      // Replace video track in all peer connections
      const screenTrack = screenStream.getVideoTracks()[0];
      Object.values(peers).forEach(pc => {
        const sender = pc.getSenders().find(s => s.track?.kind === 'video');
        if (sender) sender.replaceTrack(screenTrack);
      });

      // Show local screen share overlay
      const overlay = document.getElementById('screen-share-overlay');
      document.getElementById('screen-share-video').srcObject = screenStream;
      overlay.style.display = 'flex';

      document.getElementById('btn-screen').classList.add('active');
      document.getElementById('btn-screen').querySelector('.ctrl-label').textContent = 'Stop Share';
      socket.emit('screen-share-started', { roomId });

      screenTrack.onended = () => stopScreenShare();
    } catch { showToast('Screen share cancelled'); }
  } else {
    stopScreenShare();
  }
}

function stopScreenShare() {
  if (!screenSharing) return;
  screenSharing = false;
  screenStream?.getTracks().forEach(t => t.stop());

  // Restore camera track
  const camTrack = localStream.getVideoTracks()[0];
  Object.values(peers).forEach(pc => {
    const sender = pc.getSenders().find(s => s.track?.kind === 'video');
    if (sender && camTrack) sender.replaceTrack(camTrack);
  });

  document.getElementById('screen-share-overlay').style.display = 'none';
  document.getElementById('btn-screen').classList.remove('active');
  document.getElementById('btn-screen').querySelector('.ctrl-label').textContent = 'Share Screen';
  socket.emit('screen-share-stopped', { roomId });
}

function endCall() {
  if (confirm('Leave this meeting?')) {
    localStream?.getTracks().forEach(t => t.stop());
    screenStream?.getTracks().forEach(t => t.stop());
    Object.values(peers).forEach(pc => pc.close());
    socket.disconnect();
    window.location.href = '/';
  }
}

function toggleSidePanel() {
  sidePanelVisible = !sidePanelVisible;
  document.getElementById('side-panel').classList.toggle('hidden', !sidePanelVisible);
}

function copyRoomId() {
  const link = `${location.origin}/room/${roomId}`;
  navigator.clipboard.writeText(link).then(() => showToast('Meeting link copied! 🌸'));
}

// ═══════════════════════════════════════════════════════════
//  PANEL SWITCHING
// ═══════════════════════════════════════════════════════════

function switchPanel(name) {
  document.querySelectorAll('.panel-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.panel-content').forEach(c => c.classList.remove('active'));
  document.getElementById('tab-' + (name === 'whiteboard' ? 'wb' : name)).classList.add('active');
  document.getElementById('panel-' + (name === 'whiteboard' ? 'whiteboard' : name)).classList.add('active');

  if (!sidePanelVisible) { sidePanelVisible = true; document.getElementById('side-panel').classList.remove('hidden'); }
  if (name === 'whiteboard') resizeWhiteboard();
}

// ═══════════════════════════════════════════════════════════
//  CHAT
// ═══════════════════════════════════════════════════════════

function sendMessage() {
  const input = document.getElementById('chat-input');
  const msg   = input.value.trim();
  if (!msg) return;
  input.value = '';
  const time  = now();
  socket.emit('chat-message', { roomId, message: msg, userName, time });
  addChatBubble(msg, userName, time, true);
}

function chatKeyDown(e) { if (e.key === 'Enter') sendMessage(); }

function addChatBubble(message, name, time, isMine) {
  const container = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.className = `chat-bubble ${isMine ? 'mine' : 'theirs'}`;
  div.innerHTML = `
    <div class="bubble-header">
      <span class="bubble-name">${isMine ? 'You' : name}</span>
      <span>${time}</span>
    </div>
    <div class="bubble-text">${escapeHtml(message)}</div>
  `;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

// ═══════════════════════════════════════════════════════════
//  FILE SHARING
// ═══════════════════════════════════════════════════════════

function setupDragDrop() {
  const area = document.getElementById('upload-area');
  area.addEventListener('dragover', e => { e.preventDefault(); area.style.borderColor = 'var(--sakura-pink)'; });
  area.addEventListener('dragleave', () => { area.style.borderColor = ''; });
  area.addEventListener('drop', e => {
    e.preventDefault(); area.style.borderColor = '';
    const files = e.dataTransfer.files;
    if (files.length) uploadFiles(files);
  });
}

async function handleFileUpload(e) { await uploadFiles(e.target.files); }

async function uploadFiles(files) {
  for (const file of files) {
    showToast(`Uploading ${file.name}…`);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res  = await fetch('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) { showToast('Upload failed: ' + data.error); continue; }

      socket.emit('file-shared', {
        roomId,
        fileName: data.fileName,
        fileUrl:  data.fileUrl,
        fileSize: data.fileSize,
        userName
      });
      addSharedFile(data.fileName, data.fileUrl, data.fileSize, 'You');
      showToast(`✅ ${file.name} shared!`);
    } catch { showToast('Upload error'); }
  }
}

function addSharedFile(fileName, fileUrl, fileSize, sharedBy) {
  const list  = document.getElementById('files-list');
  const ext   = fileName.split('.').pop().toLowerCase();
  const icon  = { pdf:'📄', jpg:'🖼️', jpeg:'🖼️', png:'🖼️', gif:'🖼️',
                  doc:'📝', docx:'📝', xls:'📊', xlsx:'📊',
                  ppt:'📊', pptx:'📊', zip:'🗜️', mp4:'🎬', mp3:'🎵' }[ext] || '📎';
  const sizeStr = fileSize > 1048576 ? (fileSize/1048576).toFixed(1)+'MB' : (fileSize/1024).toFixed(0)+'KB';

  const item = document.createElement('div');
  item.className = 'file-item';
  item.innerHTML = `
    <span class="file-icon">${icon}</span>
    <div class="file-info">
      <div class="file-name">${escapeHtml(fileName)}</div>
      <div class="file-meta">${sizeStr} · ${sharedBy}</div>
    </div>
    <a class="file-dl" href="${fileUrl}" download="${fileName}" title="Download">⬇️</a>
  `;
  list.prepend(item);
}

// ═══════════════════════════════════════════════════════════
//  WHITEBOARD
// ═══════════════════════════════════════════════════════════

let wbCtx, wbDrawing = false, wbTool = 'pen', wbColor = '#D4476B', wbSize = 4;
let lastX = 0, lastY = 0;

function setupWhiteboard() {
  const canvas = document.getElementById('whiteboard');
  wbCtx = canvas.getContext('2d');
  resizeWhiteboard();
  window.addEventListener('resize', resizeWhiteboard);

  canvas.addEventListener('mousedown',  wbStart);
  canvas.addEventListener('mousemove',  wbMove);
  canvas.addEventListener('mouseup',    wbEnd);
  canvas.addEventListener('mouseleave', wbEnd);
  canvas.addEventListener('touchstart', wbTouchStart, { passive: false });
  canvas.addEventListener('touchmove',  wbTouchMove,  { passive: false });
  canvas.addEventListener('touchend',   wbEnd);
}

function resizeWhiteboard() {
  const canvas = document.getElementById('whiteboard');
  const panel  = document.getElementById('panel-whiteboard');
  const rect   = panel.getBoundingClientRect();
  const imgData = wbCtx?.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width  = rect.width || 280;
  canvas.height = Math.max(rect.height - 60, 200);
  if (imgData && wbCtx) wbCtx.putImageData(imgData, 0, 0);
}

function wbStart(e) {
  wbDrawing = true;
  const { x, y } = getCanvasPos(e);
  lastX = x; lastY = y;
}
function wbMove(e) {
  if (!wbDrawing) return;
  const { x, y } = getCanvasPos(e);
  const data = { tool: wbTool, color: wbColor, size: wbSize, x0: lastX, y0: lastY, x1: x, y1: y };
  drawOnCanvas(data, true);
  lastX = x; lastY = y;
}
function wbEnd() { wbDrawing = false; }

function wbTouchStart(e) { e.preventDefault(); wbStart(e.touches[0]); }
function wbTouchMove(e)  { e.preventDefault(); wbMove(e.touches[0]);  }

function getCanvasPos(e) {
  const rect = document.getElementById('whiteboard').getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function drawOnCanvas(data, emit) {
  const canvas = document.getElementById('whiteboard');
  const ctx    = canvas.getContext('2d');
  ctx.beginPath();
  ctx.moveTo(data.x0, data.y0);
  ctx.lineTo(data.x1, data.y1);
  ctx.strokeStyle = data.tool === 'eraser' ? '#ffffff' : data.color;
  ctx.lineWidth   = data.tool === 'eraser' ? data.size * 4 : data.size;
  ctx.lineCap     = 'round'; ctx.lineJoin = 'round';
  ctx.stroke();
  if (emit) socket.emit('whiteboard-draw', { roomId, data });
}

function setTool(tool) {
  wbTool = tool;
  document.querySelectorAll('.wb-tool').forEach(b => b.classList.remove('active'));
  document.getElementById('tool-' + tool)?.classList.add('active');
}
function setColor(c)     { wbColor = c; }
function setBrushSize(s) { wbSize  = parseInt(s); }

function clearWhiteboard() {
  const canvas = document.getElementById('whiteboard');
  wbCtx.clearRect(0, 0, canvas.width, canvas.height);
  socket.emit('whiteboard-clear', { roomId });
}

function downloadWhiteboard() {
  const canvas = document.getElementById('whiteboard');
  const link   = document.createElement('a');
  link.download = 'whiteboard.png';
  link.href     = canvas.toDataURL();
  link.click();
}

// ═══════════════════════════════════════════════════════════
//  PEOPLE LIST
// ═══════════════════════════════════════════════════════════

function updatePeopleList(users) {
  const list = document.getElementById('people-list');
  list.innerHTML = '';
  // Add self
  addPersonToList('local', userName + ' (You)');
  // Add others
  if (users) {
    Object.entries(users).forEach(([id, u]) => {
      if (id !== socket.id) addPersonToList(id, u.name);
    });
  }
}

function addPersonToList(socketId, name) {
  const list = document.getElementById('people-list');
  if (document.getElementById(`person-${socketId}`)) return;
  const item = document.createElement('div');
  item.className = 'person-item';
  item.id = `person-${socketId}`;
  item.innerHTML = `
    <div class="person-avatar">${name[0].toUpperCase()}</div>
    <span class="person-name">${escapeHtml(name)}</span>
    <div class="person-badges">🎤 📹</div>
  `;
  list.appendChild(item);
}

function updateParticipantCount(count) {
  document.getElementById('participant-count').textContent = count;
}

// ═══════════════════════════════════════════════════════════
//  TIMER
// ═══════════════════════════════════════════════════════════

function startTimer() {
  callStartTime = Date.now();
  timerInterval = setInterval(() => {
    const elapsed = Math.floor((Date.now() - callStartTime) / 1000);
    const m = String(Math.floor(elapsed / 60)).padStart(2, '0');
    const s = String(elapsed % 60).padStart(2, '0');
    document.getElementById('call-timer').textContent = `${m}:${s}`;
  }, 1000);
}

// ═══════════════════════════════════════════════════════════
//  UTILS
// ═══════════════════════════════════════════════════════════

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}

function now() {
  const d = new Date();
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function escapeHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

function spawnRoomPetals() {
  const container = document.getElementById('room-petals');
  if (!container) return;
  for (let i = 0; i < 8; i++) {
    const p = document.createElement('div');
    p.className = 'petal';
    const size = Math.random() * 10 + 6;
    p.style.cssText = `
      left: ${Math.random() * 100}%;
      width: ${size}px; height: ${size}px;
      animation-duration: ${Math.random() * 12 + 8}s;
      animation-delay: ${Math.random() * 15}s;
    `;
    container.appendChild(p);
  }
}