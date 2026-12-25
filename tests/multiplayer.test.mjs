import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { Client } from 'colyseus.js';

const PORT = 2599;

function waitForServer(proc) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server start timeout')), 10000);
    proc.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('Server listening')) {
        clearTimeout(timer);
        resolve();
      }
    });
    proc.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited early with code ${code}`));
    });
  });
}

async function moveGradually(room, from, to, steps = 5) {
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
    await new Promise((r) => setTimeout(r, 60));
  }
}

async function run() {
  const serverProc = spawn('node', ['server/dist/index.js'], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForServer(serverProc);

    const healthRes = await fetch(`http://localhost:${PORT}/health`);
    assert.equal(healthRes.status, 200);

    const clientA = new Client(`ws://localhost:${PORT}`);
    const clientB = new Client(`ws://localhost:${PORT}`);

    const roomA = await clientA.create('arena', {
      name: 'Alpha',
      isPrivate: true,
      roomCode: 'TEST1',
    });
    roomA.onMessage('respawn', () => {});

    const codeLookup = await fetch(`http://localhost:${PORT}/api/rooms/by-code/TEST1`);
    assert.equal(codeLookup.status, 200);
    const { roomId } = await codeLookup.json();
    assert.equal(roomId, roomA.roomId);

    const roomB = await clientB.joinById(roomId, { name: 'Bravo' });
    roomB.onMessage('respawn', () => {});

    let hitCount = 0;
    let damagedCount = 0;
    let killfeedMsg = null;
    roomA.onMessage('hit_confirm', () => {
      hitCount++;
    });
    roomB.onMessage('damaged', () => {
      damagedCount++;
    });
    roomA.onMessage('killfeed', (msg) => {
      killfeedMsg = msg;
    });
    roomB.onMessage('killfeed', () => {});

    await new Promise((r) => setTimeout(r, 250));
    assert.equal(roomA.state.players.size, 2);

    const posA = roomA.state.players.get(roomA.sessionId);
    const posB = roomB.state.players.get(roomB.sessionId);

    // Move Alpha to (-10, 2, 16) and Bravo to (-10, 2, 10) in an open lane
    await Promise.all([
      moveGradually(roomA, { x: posA.x, y: posA.y, z: posA.z }, { x: -10, y: 2, z: 16 }, 12),
      moveGradually(roomB, { x: posB.x, y: posB.y, z: posB.z }, { x: -10, y: 2, z: 10 }, 12),
    ]);

    // Alpha fires 3 M4A1 headshots (28 * 1.5 = 42 dmg each -> 126 dmg total -> elimination!)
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

    assert.equal(hitCount, 3, 'Alpha should get 3 confirmed hits');
    assert.equal(damagedCount, 3, 'Bravo should receive 3 damage events');
    assert.ok(killfeedMsg, 'Killfeed event should broadcast on elimination');
    assert.equal(killfeedMsg.killerName, 'Alpha');
    assert.equal(killfeedMsg.victimName, 'Bravo');
    assert.equal(killfeedMsg.isHeadshot, true);

    await roomA.leave();
    await roomB.leave();
    console.log(
      'PASS: Phase 4 multiplayer integration test (2 clients, private code, move validation, hitscan, headshot elimination, killfeed)'
    );
  } finally {
    serverProc.kill();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
