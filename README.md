# 🌸 Cherry Meet — Video Conferencing App

Google Meet style video conferencing with a beautiful Cherry Blossom theme.

## Features
- 📹 Multi-user HD video calling (WebRTC)
- 🖥️ Screen sharing
- 💬 Real-time chat (Socket.io)
- 🎨 Collaborative whiteboard
- 📁 File sharing (up to 50MB)
- 🔒 JWT authentication
- 🌸 Cherry Blossom animated theme

## Setup & Run

### 1. Install dependencies
```bash
npm install
```

### 2. Start the server
```bash
npm start
# OR for auto-reload during development:
npm run dev
```

### 3. Open in browser
```
http://localhost:3000
```

## How to use
1. Register / Login (or use Guest)
2. Click **New Meeting** → share the Meeting ID with others
3. Others click **Join** and paste the code
4. Enjoy! 🌸

## Project Structure
```
cherry-meet/
├── package.json
├── .env
├── server/
│   ├── index.js          ← Express + Socket.io server
│   └── routes/
│       ├── auth.js       ← Register / Login / JWT
│       ├── rooms.js      ← Create rooms
│       └── upload.js     ← File upload (multer)
├── public/
│   ├── index.html        ← Home / Login page
│   ├── room.html         ← Meeting room
│   ├── css/
│   │   ├── main.css      ← Cherry Blossom theme
│   │   └── room.css      ← Room layout styles
│   └── js/
│       ├── home.js       ← Auth + meeting creation
│       └── room.js       ← WebRTC + Socket.io logic
└── uploads/              ← Shared files stored here
```

## Tech Stack
- **Frontend**: HTML, CSS, Vanilla JS
- **Backend**: Node.js + Express
- **Real-time**: Socket.io
- **Video**: WebRTC (peer-to-peer)
- **Auth**: JWT + bcryptjs
- **File Upload**: Multer