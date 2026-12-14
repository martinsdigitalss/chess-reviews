import express from 'express';
import cors from 'cors';
import 'dotenv/config';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Chess.com API proxy endpoints
app.get('/api/player/:username', async (req, res) => {
  try {
    const { username } = req.params;
    const response = await fetch(`https://api.chess.com/pub/player/${username.toLowerCase()}`, {
      headers: { 'User-Agent': 'ChessReviewApp/1.0' }
    });
    if (!response.ok) throw new Error('Player not found');
    const data = await response.json();
    res.json(data);
  } catch (error) {
    res.status(404).json({ error: 'Player not found' });
  }
});

app.get('/api/player/:username/games/archives', async (req, res) => {
  try {
    const { username } = req.params;
    const response = await fetch(`https://api.chess.com/pub/player/${username.toLowerCase()}/games/archives`, {
      headers: { 'User-Agent': 'ChessReviewApp/1.0' }
    });
    if (!response.ok) throw new Error('Archives not found');
    const data = await response.json();
    res.json(data);
  } catch (error) {
    res.status(404).json({ error: 'Archives not found' });
  }
});

app.get('/api/player/:username/games/:year/:month', async (req, res) => {
  try {
    const { username, year, month } = req.params;
    const response = await fetch(`https://api.chess.com/pub/player/${username.toLowerCase()}/games/${year}/${month}`, {
      headers: { 'User-Agent': 'ChessReviewApp/1.0' }
    });
    if (!response.ok) throw new Error('Games not found');
    const data = await response.json();
    res.json(data);
  } catch (error) {
    res.status(404).json({ error: 'Games not found' });
  }
});

app.get('/api/game/pgn', async (req, res) => {
  try {
    const { url } = req.query;
    if (!url || typeof url !== 'string') {
      return res.status(400).json({ error: 'URL parameter required' });
    }
    const response = await fetch(url, {
      headers: { 'User-Agent': 'ChessReviewApp/1.0', 'Accept': 'application/x-chess-pgn' }
    });
    if (!response.ok) throw new Error('PGN not found');
    const pgn = await response.text();
    res.set('Content-Type', 'application/x-chess-pgn');
    res.send(pgn);
  } catch (error) {
    res.status(404).json({ error: 'PGN not found' });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});