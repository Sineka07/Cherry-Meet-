const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');

// Create a new room
router.post('/create', (req, res) => {
  const roomId = uuidv4().substring(0, 8);
  res.json({ roomId, link: `/room/${roomId}` });
});

// Validate room exists (optional check)
router.get('/:roomId', (req, res) => {
  res.json({ roomId: req.params.roomId, valid: true });
});

module.exports = router;