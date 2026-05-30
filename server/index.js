require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const cors = require('cors');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Routes
const authRoutes   = require('./routes/auth');
const roomRoutes   = require('./routes/rooms');
const uploadRoutes = require('./routes/upload');
app.use('/api/auth',   authRoutes);
app.use('/api/rooms',  roomRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

app.get('/', (req, res) =>
  res.sendFile(path.join(__dirname, '../public/index.html')));
app.get('/room/:roomId', (req, res) =>
  res.sendFile(path.join(__dirname, '../public/room.html')));

// Rooms store
const rooms = {};

io.on('connection', (socket) => {
  console.log('✅ Connected:', socket.id);

  socket.on('join-room', ({ roomId, userName }) => {
    socket.join(roomId);
    if (!rooms[roomId]) rooms[roomId] = { users: {} };
    rooms[roomId].users[socket.id] = { name: userName, video: true, audio: true };
    socket.to(roomId).emit('user-joined', {
      socketId: socket.id, userName, users: rooms[roomId].users
    });
    socket.emit('existing-users', { users: rooms[roomId].users, roomId });
  });

  socket.on('offer',         ({ offer, to, from, userName }) => io.to(to).emit('offer',         { offer, from, userName }));
  socket.on('answer',        ({ answer, to, from })          => io.to(to).emit('answer',        { answer, from }));
  socket.on('ice-candidate', ({ candidate, to, from })       => io.to(to).emit('ice-candidate', { candidate, from }));

  socket.on('toggle-video', ({ roomId, enabled }) => {
    if (rooms[roomId]?.users[socket.id]) rooms[roomId].users[socket.id].video = enabled;
    socket.to(roomId).emit('user-toggle-video', { socketId: socket.id, enabled });
  });
  socket.on('toggle-audio', ({ roomId, enabled }) => {
    if (rooms[roomId]?.users[socket.id]) rooms[roomId].users[socket.id].audio = enabled;
    socket.to(roomId).emit('user-toggle-audio', { socketId: socket.id, enabled });
  });

  socket.on('screen-share-started', ({ roomId }) => socket.to(roomId).emit('user-screen-share', { socketId: socket.id, sharing: true }));
  socket.on('screen-share-stopped', ({ roomId }) => socket.to(roomId).emit('user-screen-share', { socketId: socket.id, sharing: false }));

  socket.on('chat-message',  ({ roomId, message, userName, time }) => io.to(roomId).emit('chat-message',  { message, userName, time, socketId: socket.id }));
  socket.on('whiteboard-draw',  ({ roomId, data }) => socket.to(roomId).emit('whiteboard-draw', data));
  socket.on('whiteboard-clear', ({ roomId })       => io.to(roomId).emit('whiteboard-clear'));
  socket.on('file-shared', ({ roomId, fileName, fileUrl, fileSize, userName }) =>
    io.to(roomId).emit('file-shared', { fileName, fileUrl, fileSize, userName, socketId: socket.id }));

  socket.on('disconnect', () => {
    for (const roomId in rooms) {
      if (rooms[roomId].users[socket.id]) {
        const userName = rooms[roomId].users[socket.id].name;
        delete rooms[roomId].users[socket.id];
        socket.to(roomId).emit('user-left', { socketId: socket.id, userName });
        if (!Object.keys(rooms[roomId].users).length) delete rooms[roomId];
        break;
      }
    }
    console.log('❌ Disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`\n🌸 Cherry Meet running at http://localhost:${PORT}\n`));