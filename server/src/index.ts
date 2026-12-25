import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import colyseus from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ArenaRoom } from './rooms/ArenaRoom.js';

const { Server, matchMaker } = colyseus;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const port = Number(process.env.PORT) || 2567;
const app = express();

app.use((_req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    game: 'REALSTRIKE',
    uptime: process.uptime(),
  });
});

app.get('/api/rooms', async (_req, res) => {
  try {
    const rooms = await matchMaker.query({ name: 'arena' });
    const publicRooms = rooms
      .filter((r) => !r.metadata?.isPrivate)
      .map((r) => ({
        roomId: r.roomId,
        clients: r.clients,
        maxClients: r.maxClients,
        mode: r.metadata?.mode ?? 'ffa',
        mapId: r.metadata?.mapId ?? 'arena',
        phase: r.metadata?.phase ?? 'playing',
      }));
    res.json({ rooms: publicRooms });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/rooms/by-code/:code', async (req, res) => {
  try {
    const code = req.params.code.trim().toUpperCase();
    const rooms = await matchMaker.query({ name: 'arena' });
    const found = rooms.find((r) => r.metadata?.roomCode === code);
    if (!found) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    res.json({ roomId: found.roomId, clients: found.clients, maxClients: found.maxClients });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

const clientDistDir = path.resolve(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path === '/health') {
      next();
      return;
    }
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

const httpServer = createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({
    server: httpServer,
  }),
});

gameServer.define('arena', ArenaRoom).filterBy(['isPrivate', 'roomCode', 'mapId', 'mode']);

httpServer.listen(port, () => {
  console.log(`[REALSTRIKE] Server listening on http://localhost:${port}`);
});
