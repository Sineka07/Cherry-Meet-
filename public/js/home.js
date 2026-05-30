// ─── Cherry Meet — Home Page JS ───────────────────────────
const API = '';

// ── Petal Animation ──
(function spawnPetals() {
  const container = document.getElementById('petals');
  if (!container) return;
  for (let i = 0; i < 18; i++) {
    const p = document.createElement('div');
    p.className = 'petal';
    const size = Math.random() * 14 + 8;
    p.style.cssText = `
      left: ${Math.random() * 100}%;
      width: ${size}px; height: ${size}px;
      animation-duration: ${Math.random() * 8 + 6}s;
      animation-delay: ${Math.random() * 10}s;
      opacity: ${Math.random() * 0.5 + 0.3};
      transform: rotate(${Math.random() * 360}deg);
    `;
    container.appendChild(p);
  }
})();

// ── Tab Switch ──
function switchTab(tab) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
  document.getElementById('tab-' + tab).classList.add('active');
  document.getElementById(tab + '-form').classList.add('active');
}

// ── Auth State ──
let currentUser = null;

window.addEventListener('DOMContentLoaded', () => {
  const token = localStorage.getItem('cm_token');
  const user  = localStorage.getItem('cm_user');
  if (token && user) {
    currentUser = JSON.parse(user);
    showMeetingPanel();
  }
});

function showMeetingPanel() {
  document.querySelector('.auth-card').style.display = 'none';
  document.getElementById('meeting-panel').style.display = 'block';
  document.getElementById('user-name-display').textContent = currentUser.name;
}

// ── Login ──
async function handleLogin(e) {
  e.preventDefault();
  const email    = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;
  const errEl    = document.getElementById('login-error');
  errEl.textContent = '';

  try {
    const res  = await fetch(`${API}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) { errEl.textContent = data.error || 'Login failed'; return; }

    localStorage.setItem('cm_token', data.token);
    localStorage.setItem('cm_user',  JSON.stringify(data.user));
    currentUser = data.user;
    showMeetingPanel();
  } catch {
    errEl.textContent = 'Network error. Please try again.';
  }
}

// ── Register ──
async function handleRegister(e) {
  e.preventDefault();
  const name     = document.getElementById('reg-name').value;
  const email    = document.getElementById('reg-email').value;
  const password = document.getElementById('reg-password').value;
  const errEl    = document.getElementById('register-error');
  errEl.textContent = '';

  try {
    const res  = await fetch(`${API}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password })
    });
    const data = await res.json();
    if (!res.ok) { errEl.textContent = data.error || 'Registration failed'; return; }

    localStorage.setItem('cm_token', data.token);
    localStorage.setItem('cm_user',  JSON.stringify(data.user));
    currentUser = data.user;
    showMeetingPanel();
  } catch {
    errEl.textContent = 'Network error. Please try again.';
  }
}

// ── Guest ──
function continueAsGuest() {
  const guestId = 'Guest_' + Math.floor(Math.random() * 9000 + 1000);
  currentUser   = { name: guestId, email: '', id: guestId };
  localStorage.setItem('cm_user', JSON.stringify(currentUser));
  showMeetingPanel();
}

// ── Create Meeting ──
async function createMeeting() {
  try {
    const res  = await fetch(`${API}/api/rooms/create`, { method: 'POST' });
    const data = await res.json();
    window.location.href = `/room/${data.roomId}`;
  } catch {
    alert('Could not create meeting. Is the server running?');
  }
}

// ── Join Meeting ──
function joinMeeting() {
  const code = document.getElementById('join-code').value.trim();
  if (!code) { alert('Enter a meeting code'); return; }
  window.location.href = `/room/${code}`;
}

// ── Logout ──
function logout() {
  localStorage.removeItem('cm_token');
  localStorage.removeItem('cm_user');
  currentUser = null;
  document.querySelector('.auth-card').style.display = 'block';
  document.getElementById('meeting-panel').style.display = 'none';
}