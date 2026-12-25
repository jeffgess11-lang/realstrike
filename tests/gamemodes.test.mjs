import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { Client } from 'colyseus.js';

const PORT = 2601;

function waitForServer(proc) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server start timeout')), 10000);
    proc.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('Server listening')) {
        clearTimeout(timer);
        resolve();
      }
    });
    proc.stderr.on('data', (chunk) => process.stderr.write(chunk));
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited early with code ${code}`));
    });
  });
}

async function moveGradually(room, fromRef, to) {
  const from = { x: fromRef.x, y: fromRef.y, z: fromRef.z };
  const dist = Math.hypot(to.x - from.x, to.z - from.z);
  const steps = Math.max(8, Math.ceil(dist / 2.2));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    room.send('move', {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
      z: from.z + (to.z - from.z) * t,
      yaw: 0,
      pitch: 0,
      crouching: false,
      seq: i,
    });
    await new Promise((r) => setTimeout(r, 85));
  }
}

async function testTdm(client) {
  const roomA = await client.create('arena', {
    name: 'Alpha1',
    mode: 'tdm',
    mapId: 'arena',
    isPrivate: true,
    roomCode: 'TDM01',
  });
  const roomB = await client.joinById(roomA.roomId, { name: 'Bravo1' });
  for (const r of [roomA, roomB]) {
    r.onMessage('respawn', () => {});
    r.onMessage('hit_confirm', () => {});
    r.onMessage('damaged', () => {});
    r.onMessage('killfeed', () => {});
  }
  await new Promise((r) => setTimeout(r, 200));

  const pA = roomA.state.players.get(roomA.sessionId);
  const pB = roomB.state.players.get(roomB.sessionId);
  assert.equal(pA.team, 1, 'First player should be Team 1');
  assert.equal(pB.team, 2, 'Second player should be Team 2');

  await Promise.all([
    moveGradually(roomA, pA, { x: -10, y: 2, z: 16 }, 12),
    moveGradually(roomB, pB, { x: -10, y: 2, z: 10 }, 12),
  ]);

  for (let i = 0; i < 3; i++) {
    roomA.send('fire', {
      originX: -10,
      originY: 2.65,
      originZ: 16,
      dirX: 0,
      dirY: 0,
      dirZ: -1,
      weaponId: 'm4a1',
    });
    await new Promise((r) => setTimeout(r, 110));
  }
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(roomA.state.team1Score, 1, 'Team 1 should score 1 point in TDM');

  await roomA.leave();
  await roomB.leave();
  console.log('PASS: TDM team assignment + team scoring');
}

async function testDomination(client) {
  const roomA = await client.create('arena', {
    name: 'Capper',
    mode: 'domination',
    mapId: 'arena',
    isPrivate: true,
    roomCode: 'DOM01',
  });
  roomA.onMessage('respawn', () => {});
  await new Promise((r) => setTimeout(r, 200));

  assert.equal(roomA.state.objectives.length, 3, 'Domination should have 3 capture points');
  const pA = roomA.state.players.get(roomA.sessionId);
  const objA = roomA.state.objectives[0];

  // Move onto Point A (0, 2, -10) and hold for ~3.5s
  await moveGradually(roomA, pA, { x: objA.x, y: 2, z: objA.z }, 12);
  await new Promise((r) => setTimeout(r, 4300));

  assert.equal(roomA.state.objectives[0].ownerTeam, 1, 'Team 1 should own Point A');
  assert.ok(roomA.state.team1Score >= 1, 'Team 1 should earn Domination tick score');

  await roomA.leave();
  console.log('PASS: Domination point capture + tick scoring');
}

async function testSearchAndDestroy(client) {
  const roomA = await client.create('arena', {
    name: 'Attacker',
    mode: 'snd',
    mapId: 'arena',
    isPrivate: true,
    roomCode: 'SND01',
  });
  const roomB = await client.joinById(roomA.roomId, { name: 'Defender' });
  let roundOverMsg = null;
  roomA.onMessage('round_over', (m) => {
    roundOverMsg = m;
  });
  roomB.onMessage('round_over', () => {});
  roomA.onMessage('respawn', () => {});
  roomB.onMessage('respawn', () => {});

  await new Promise((r) => setTimeout(r, 200));
  assert.equal(roomA.state.objectives.length, 2, 'S&D should have 2 bomb sites');

  const siteA = roomA.state.objectives[0];
  const pA = roomA.state.players.get(roomA.sessionId);
  const pB = roomB.state.players.get(roomB.sessionId);

  // Move Attacker and Defender to Site A
  await Promise.all([
    moveGradually(roomA, pA, { x: siteA.x, y: 2, z: siteA.z }, 12),
    moveGradually(roomB, pB, { x: siteA.x + 1, y: 2, z: siteA.z }, 12),
  ]);

  // Attacker plants bomb (3.0s)
  roomA.send('objective_action', { active: true });
  await new Promise((r) => setTimeout(r, 3400));
  roomA.send('objective_action', { active: false });

  assert.equal(roomA.state.bombState, 'planted', 'Bomb should be planted');
  assert.equal(roomA.state.bombSite, 'A', 'Bomb should be planted at Site A');

  // Defender defuses bomb (4.0s)
  roomB.send('objective_action', { active: true });
  await new Promise((r) => setTimeout(r, 4400));
  roomB.send('objective_action', { active: false });

  assert.ok(roundOverMsg, 'round_over should broadcast after defuse');
  assert.equal(roundOverMsg.winnerTeam, 2, 'Defenders should win round on defuse');
  assert.equal(roundOverMsg.reason, 'bomb_defused');
  assert.equal(roomA.state.team2Score, 1, 'Defenders should have 1 round win');

  await roomA.leave();
  await roomB.leave();
  console.log('PASS: Search & Destroy plant, defuse, and round transition');
}

async function run() {
  const serverProc = spawn('node', ['server/dist/index.js'], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForServer(serverProc);
    const client = new Client(`ws://localhost:${PORT}`);
    await testTdm(client);
    await testDomination(client);
    await testSearchAndDestroy(client);
    console.log('ALL PHASE 7 GAME MODE TESTS PASSED');
  } finally {
    serverProc.kill();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
