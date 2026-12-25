import {
  GAME_MODES,
  type GameMode,
  type MapId,
  MAPS,
  type PublicRoomSummary,
} from '@realstrike/shared';

export interface LobbyCallbacks {
  onQuickPlay: (name: string, mapId: MapId, mode: GameMode) => Promise<void>;
  onCreatePrivate: (name: string, mapId: MapId, mode: GameMode) => Promise<void>;
  onJoinCode: (name: string, code: string) => Promise<void>;
  onJoinRoomId: (name: string, roomId: string) => Promise<void>;
  onRefreshRooms: () => Promise<PublicRoomSummary[]>;
  onOfflinePractice: (mapId: MapId) => Promise<void>;
}

const NAME_KEY = 'realstrike_player_name_v1';
const MAP_KEY = 'realstrike_selected_map_v1';
const MODE_KEY = 'realstrike_selected_mode_v1';

export class LobbyModal {
  private readonly root: HTMLDivElement;
  private readonly nameInput: HTMLInputElement;
  private readonly mapSelect: HTMLSelectElement;
  private readonly modeSelect: HTMLSelectElement;
  private readonly codeInput: HTMLInputElement;
  private readonly statusEl: HTMLDivElement;
  private readonly roomsListEl: HTMLDivElement;
  public isOpen = true;

  constructor(private readonly callbacks: LobbyCallbacks) {
    this.root = document.createElement('div');
    Object.assign(this.root.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '35',
      background: 'rgba(8, 12, 20, 0.86)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '16px',
    });

    const card = document.createElement('div');
    Object.assign(card.style, {
      width: 'min(560px, 100%)',
      maxHeight: '92vh',
      overflowY: 'auto',
      background: '#0f172a',
      border: '1px solid rgba(255,255,255,0.16)',
      borderRadius: '16px',
      padding: '22px',
      color: '#f8fafc',
      boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
    });

    const savedName = localStorage.getItem(NAME_KEY) || 'Operator';
    const savedMap = (localStorage.getItem(MAP_KEY) as MapId) || 'monroe_108_w_elm';
    const savedMode = (localStorage.getItem(MODE_KEY) as GameMode) || 'tdm';

    const mapOptions = Object.values(MAPS)
      .map(
        (m) =>
          `<option value="${m.id}" ${m.id === savedMap ? 'selected' : ''}>${m.name}</option>`
      )
      .join('');

    const modeOptions = Object.values(GAME_MODES)
      .map(
        (m) =>
          `<option value="${m.id}" ${m.id === savedMode ? 'selected' : ''}>${m.name} (${m.shortName})</option>`
      )
      .join('');

    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <div>
          <h1 style="font-size:24px;font-weight:800;letter-spacing:0.06em;">REALSTRIKE</h1>
          <div style="font-size:12px;color:#94a3b8;">Multiplayer Browser FPS • FFA, TDM, Domination &amp; S&amp;D</div>
        </div>
        <button id="lb-practice" type="button" style="background:#10b981;color:#fff;border:none;border-radius:8px;padding:9px 13px;font-weight:700;cursor:pointer;">Play Solo / Explore</button>
      </div>

      <label style="display:block;margin-bottom:10px;">
        <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;">Callsign (Guest Mode)</div>
        <input id="lb-name" type="text" maxlength="16" value="${savedName}" style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;font-size:15px;" />
      </label>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">
        <label style="display:block;">
          <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;">Map</div>
          <select id="lb-map" style="width:100%;padding:10px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;font-size:13px;font-weight:600;">
            ${mapOptions}
          </select>
        </label>
        <label style="display:block;">
          <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;">Game Mode</div>
          <select id="lb-mode" style="width:100%;padding:10px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;font-size:13px;font-weight:600;">
            ${modeOptions}
          </select>
        </label>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
        <button id="lb-quick" type="button" style="padding:13px;border-radius:10px;border:none;background:#2563eb;color:#fff;font-weight:700;font-size:15px;cursor:pointer;">Quick Play</button>
        <button id="lb-private" type="button" style="padding:13px;border-radius:10px;border:1px solid #475569;background:#1e293b;color:#fff;font-weight:700;font-size:15px;cursor:pointer;">Create Private Match</button>
      </div>

      <div style="display:flex;gap:8px;margin-bottom:14px;">
        <input id="lb-code" type="text" maxlength="8" placeholder="Enter Room Code (e.g. A1B2C)" style="flex:1;padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;text-transform:uppercase;font-size:14px;" />
        <button id="lb-join-code" type="button" style="padding:10px 16px;border-radius:10px;border:none;background:#0ea5e9;color:#fff;font-weight:700;cursor:pointer;">Join Code</button>
      </div>

      <div style="border-top:1px solid #1e293b;padding-top:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span style="font-size:13px;font-weight:700;color:#cbd5e1;">Active Public Matches</span>
          <button id="lb-refresh" type="button" style="background:transparent;color:#60a5fa;border:none;font-size:13px;font-weight:600;cursor:pointer;">Refresh</button>
        </div>
        <div id="lb-rooms" style="display:grid;gap:6px;max-height:130px;overflow-y:auto;font-size:13px;color:#94a3b8;">
          Loading rooms...
        </div>
      </div>

      <div id="lb-status" style="margin-top:12px;font-size:13px;color:#facc15;min-height:18px;"></div>
    `;

    this.root.appendChild(card);
    document.body.appendChild(this.root);

    this.nameInput = card.querySelector('#lb-name') as HTMLInputElement;
    this.mapSelect = card.querySelector('#lb-map') as HTMLSelectElement;
    this.modeSelect = card.querySelector('#lb-mode') as HTMLSelectElement;
    this.codeInput = card.querySelector('#lb-code') as HTMLInputElement;
    this.statusEl = card.querySelector('#lb-status') as HTMLDivElement;
    this.roomsListEl = card.querySelector('#lb-rooms') as HTMLDivElement;

    const getName = (): string => {
      const n = this.nameInput.value.trim() || 'Operator';
      localStorage.setItem(NAME_KEY, n);
      return n;
    };

    const getMap = (): MapId => {
      const m = (this.mapSelect.value as MapId) || 'monroe_108_w_elm';
      localStorage.setItem(MAP_KEY, m);
      return m;
    };

    const getMode = (): GameMode => {
      const gm = (this.modeSelect.value as GameMode) || 'tdm';
      localStorage.setItem(MODE_KEY, gm);
      return gm;
    };

    const runAction = async (fn: () => Promise<void>): Promise<void> => {
      this.statusEl.textContent = 'Loading...';
      try {
        await fn();
        this.statusEl.textContent = '';
      } catch (err) {
        this.statusEl.textContent = err instanceof Error ? err.message : 'Connection failed';
      }
    };

    card.querySelector('#lb-quick')!.addEventListener('click', () => {
      void runAction(() => this.callbacks.onQuickPlay(getName(), getMap(), getMode()));
    });

    card.querySelector('#lb-private')!.addEventListener('click', () => {
      void runAction(() => this.callbacks.onCreatePrivate(getName(), getMap(), getMode()));
    });

    card.querySelector('#lb-join-code')!.addEventListener('click', () => {
      const code = this.codeInput.value.trim();
      if (!code) {
        this.statusEl.textContent = 'Enter a room code first.';
        return;
      }
      void runAction(() => this.callbacks.onJoinCode(getName(), code));
    });

    card.querySelector('#lb-refresh')!.addEventListener('click', () => {
      void this.refreshRooms();
    });

    card.querySelector('#lb-practice')!.addEventListener('click', () => {
      void runAction(async () => {
        await this.callbacks.onOfflinePractice(getMap());
        this.close();
      });
    });

    void this.refreshRooms();
  }

  public open(message = ''): void {
    this.isOpen = true;
    this.statusEl.textContent = message;
    this.root.style.display = 'flex';
    void this.refreshRooms();
  }

  public close(): void {
    this.isOpen = false;
    this.root.style.display = 'none';
  }

  public async refreshRooms(): Promise<void> {
    try {
      const rooms = await this.callbacks.onRefreshRooms();
      if (rooms.length === 0) {
        this.roomsListEl.innerHTML = '<div>No public rooms active — click Quick Play to start one!</div>';
        return;
      }
      this.roomsListEl.innerHTML = '';
      for (const r of rooms) {
        const mapName = MAPS[r.mapId]?.name ?? r.mapId;
        const modeShort = GAME_MODES[r.mode]?.shortName ?? r.mode.toUpperCase();
        const row = document.createElement('div');
        Object.assign(row.style, {
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: '#1e293b',
          padding: '8px 10px',
          borderRadius: '8px',
        });
        row.innerHTML = `<span><strong>[${modeShort}]</strong> ${mapName} (${r.clients}/${r.maxClients})</span>`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Join';
        Object.assign(btn.style, {
          background: '#2563eb',
          color: '#fff',
          border: 'none',
          borderRadius: '6px',
          padding: '6px 12px',
          fontWeight: '700',
          cursor: 'pointer',
        });
        btn.addEventListener('click', () => {
          const name = this.nameInput.value.trim() || 'Operator';
          localStorage.setItem(NAME_KEY, name);
          void this.callbacks.onJoinRoomId(name, r.roomId);
        });
        row.appendChild(btn);
        this.roomsListEl.appendChild(row);
      }
    } catch {
      this.roomsListEl.innerHTML = '<div>Server offline — click Play Solo / Explore or start server.</div>';
    }
  }
}
