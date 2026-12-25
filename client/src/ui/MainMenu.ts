import {
  GAME_MODES,
  type GameMode,
  type MapId,
  MAPS,
  type PublicRoomSummary,
  SHARED_WEAPONS,
  type WeaponId,
} from '@realstrike/shared';
import type { SoloMode } from '../gameplay/OfflineBots.ts';
import {
  getRankTitle,
  OPERATOR_STYLES,
  type ProgressionStore,
  xpForLevel,
} from '../progression/ProgressionStore.ts';

export interface MainMenuCallbacks {
  onPlaySolo: (mapId: MapId, soloMode: SoloMode) => Promise<void>;
  onQuickPlay: (name: string, mapId: MapId, mode: GameMode) => Promise<void>;
  onCreatePrivate: (name: string, mapId: MapId, mode: GameMode) => Promise<void>;
  onJoinCode: (name: string, code: string) => Promise<void>;
  onJoinRoomId: (name: string, roomId: string) => Promise<void>;
  onRefreshRooms: () => Promise<PublicRoomSummary[]>;
  onOpenLoadout: () => void;
  onOpenSettings: () => void;
  onUiClick: () => void;
}

type MenuTab = 'play' | 'multiplayer' | 'operators' | 'progression' | 'profile';

const MAP_KEY = 'realstrike_selected_map_v1';
const MODE_KEY = 'realstrike_selected_mode_v1';

export class MainMenu {
  private readonly root: HTMLDivElement;
  private readonly navEl: HTMLDivElement;
  private readonly contentEl: HTMLDivElement;
  private readonly headerRankEl: HTMLDivElement;
  private readonly statusEl: HTMLDivElement;

  public isOpen = true;
  private activeTab: MenuTab = 'play';
  private selectedMap: MapId = (localStorage.getItem(MAP_KEY) as MapId) || 'monroe_108_w_elm';
  private selectedMode: GameMode = (localStorage.getItem(MODE_KEY) as GameMode) || 'tdm';
  private publicRooms: PublicRoomSummary[] = [];

  constructor(
    private readonly progression: ProgressionStore,
    private readonly callbacks: MainMenuCallbacks
  ) {
    if (!(this.selectedMap in MAPS)) this.selectedMap = 'monroe_108_w_elm';
    if (!(this.selectedMode in GAME_MODES)) this.selectedMode = 'tdm';

    this.root = document.createElement('div');
    Object.assign(this.root.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '35',
      background:
        'radial-gradient(circle at 20% 15%, rgba(37, 99, 235, 0.24), rgba(7, 10, 18, 0.94) 65%)',
      backdropFilter: 'blur(10px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '14px',
    });

    const shell = document.createElement('div');
    Object.assign(shell.style, {
      width: 'min(860px, 100%)',
      maxHeight: '92vh',
      display: 'flex',
      flexDirection: 'column',
      background: 'rgba(13, 19, 34, 0.96)',
      border: '1px solid rgba(148, 163, 184, 0.24)',
      borderRadius: '16px',
      overflow: 'hidden',
      color: '#f8fafc',
      boxShadow: '0 24px 64px rgba(0,0,0,0.7)',
    });

    shell.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 20px;border-bottom:1px solid rgba(148,163,184,0.16);background:rgba(15,23,42,0.9);">
        <div>
          <div style="font-size:22px;font-weight:900;letter-spacing:0.1em;color:#f8fafc;">REALSTRIKE</div>
          <div style="font-size:11px;color:#94a3b8;letter-spacing:0.06em;">TACTICAL MULTIPLAYER &amp; HOMETOWN FPS</div>
        </div>
        <div id="mm-rank" style="text-align:right;font-size:12px;"></div>
      </div>
      <div id="mm-nav" style="display:flex;flex-wrap:wrap;gap:6px;padding:10px 16px;background:rgba(15,23,42,0.65);border-bottom:1px solid rgba(148,163,184,0.14);"></div>
      <div id="mm-content" style="padding:18px 20px;overflow-y:auto;flex:1;"></div>
      <div id="mm-status" style="padding:8px 20px;font-size:12px;color:#facc15;min-height:28px;border-top:1px solid rgba(148,163,184,0.12);background:rgba(10,14,24,0.75);"></div>
    `;

    this.root.appendChild(shell);
    document.body.appendChild(this.root);

    this.navEl = shell.querySelector('#mm-nav') as HTMLDivElement;
    this.contentEl = shell.querySelector('#mm-content') as HTMLDivElement;
    this.headerRankEl = shell.querySelector('#mm-rank') as HTMLDivElement;
    this.statusEl = shell.querySelector('#mm-status') as HTMLDivElement;

    this.render();
    void this.refreshRooms();
  }

  public open(message = ''): void {
    this.isOpen = true;
    this.statusEl.textContent = message;
    this.root.style.display = 'flex';
    this.render();
    void this.refreshRooms();
  }

  public close(): void {
    this.isOpen = false;
    this.root.style.display = 'none';
  }

  private async runAction(fn: () => Promise<void>): Promise<void> {
    this.callbacks.onUiClick();
    this.statusEl.textContent = 'Deploying...';
    try {
      await fn();
      this.statusEl.textContent = '';
    } catch (err) {
      this.statusEl.textContent = err instanceof Error ? err.message : 'Action failed';
    }
  }

  private async refreshRooms(): Promise<void> {
    try {
      this.publicRooms = await this.callbacks.onRefreshRooms();
    } catch {
      this.publicRooms = [];
    }
    if (this.activeTab === 'multiplayer' && this.isOpen) {
      this.renderContent();
    }
  }

  private render(): void {
    const p = this.progression.profile;
    const needed = xpForLevel(p.level);
    const pct = Math.min(100, Math.round((p.xp / needed) * 100));
    this.headerRankEl.innerHTML = `
      <div style="font-weight:800;color:#60a5fa;">${p.callsign} • LVL ${p.level} ${getRankTitle(p.level)}</div>
      <div style="display:flex;align-items:center;gap:8px;justify-content:flex-end;margin-top:3px;">
        <span style="color:#94a3b8;">${p.xp}/${needed} XP</span>
        <div style="width:90px;height:6px;background:#1e293b;border-radius:4px;overflow:hidden;">
          <div style="height:100%;width:${pct}%;background:#3b82f6;"></div>
        </div>
      </div>
    `;

    this.renderNav();
    this.renderContent();
  }

  private renderNav(): void {
    const tabs: Array<{ id: MenuTab | 'loadouts' | 'settings'; label: string }> = [
      { id: 'play', label: 'PLAY' },
      { id: 'multiplayer', label: 'MULTIPLAYER' },
      { id: 'loadouts', label: 'LOADOUTS' },
      { id: 'operators', label: 'OPERATORS' },
      { id: 'progression', label: 'PROGRESSION' },
      { id: 'profile', label: 'PROFILE' },
      { id: 'settings', label: 'SETTINGS' },
    ];

    this.navEl.innerHTML = '';
    for (const t of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = t.label;
      const isActive = this.activeTab === t.id;
      Object.assign(btn.style, {
        padding: '8px 13px',
        borderRadius: '8px',
        border: isActive ? '1px solid #60a5fa' : '1px solid rgba(148,163,184,0.2)',
        background: isActive ? '#2563eb' : 'rgba(30,41,59,0.75)',
        color: '#f8fafc',
        fontWeight: '700',
        fontSize: '12px',
        letterSpacing: '0.05em',
        cursor: 'pointer',
      });
      btn.addEventListener('click', () => {
        this.callbacks.onUiClick();
        if (t.id === 'loadouts') {
          this.callbacks.onOpenLoadout();
          return;
        }
        if (t.id === 'settings') {
          this.callbacks.onOpenSettings();
          return;
        }
        this.activeTab = t.id;
        this.render();
      });
      this.navEl.appendChild(btn);
    }
  }

  private renderContent(): void {
    if (this.activeTab === 'play') this.renderPlayTab();
    else if (this.activeTab === 'multiplayer') this.renderMultiplayerTab();
    else if (this.activeTab === 'operators') this.renderOperatorsTab();
    else if (this.activeTab === 'progression') this.renderProgressionTab();
    else this.renderProfileTab();
  }

  private renderPlayTab(): void {
    const mapOptions = Object.values(MAPS)
      .map(
        (m) =>
          `<option value="${m.id}" ${m.id === this.selectedMap ? 'selected' : ''}>${m.name}</option>`
      )
      .join('');

    this.contentEl.innerHTML = `
      <div style="margin-bottom:14px;">
        <div style="font-size:12px;color:#94a3b8;margin-bottom:5px;font-weight:700;">SELECT MAP</div>
        <select id="mm-solo-map" style="width:100%;padding:11px 12px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;font-size:14px;font-weight:700;">
          ${mapOptions}
        </select>
        <div style="font-size:12px;color:#94a3b8;margin-top:4px;">${MAPS[this.selectedMap].description}</div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;">
        <div style="background:linear-gradient(145deg,#1e3a8a,#0f172a);border:1px solid #3b82f6;border-radius:12px;padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
          <div>
            <div style="font-size:11px;color:#93c5fd;font-weight:800;letter-spacing:0.06em;">OFFLINE AI TEST LOBBY</div>
            <h3 style="font-size:18px;font-weight:800;margin:4px 0;">Bot Skirmish (5 Bots)</h3>
            <p style="font-size:12px;color:#cbd5e1;line-height:1.45;">Battle 5 strafing AI operators on your map to test weapons, touch controls, and aim anytime.</p>
          </div>
          <button id="mm-play-bots" type="button" style="padding:11px;border-radius:9px;border:none;background:#3b82f6;color:#fff;font-weight:800;cursor:pointer;">Deploy vs Bots</button>
        </div>

        <div style="background:linear-gradient(145deg,#365314,#0f172a);border:1px solid #65a30d;border-radius:12px;padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
          <div>
            <div style="font-size:11px;color:#bef264;font-weight:800;letter-spacing:0.06em;">WAVE SURVIVAL</div>
            <h3 style="font-size:18px;font-weight:800;margin:4px 0;">Zombies Survival</h3>
            <p style="font-size:12px;color:#cbd5e1;line-height:1.45;">Hold off escalating waves of infected swarming St. Mary's Park and West Elm Ave. Ammo refills each wave!</p>
          </div>
          <button id="mm-play-zombies" type="button" style="padding:11px;border-radius:9px;border:none;background:#65a30d;color:#fff;font-weight:800;cursor:pointer;">Start Wave 1</button>
        </div>

        <div style="background:rgba(30,41,59,0.75);border:1px solid #334155;border-radius:12px;padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
          <div>
            <div style="font-size:11px;color:#94a3b8;font-weight:800;letter-spacing:0.06em;">FREE ROAM &amp; DRILLS</div>
            <h3 style="font-size:18px;font-weight:800;margin:4px 0;">Explore &amp; Target Range</h3>
            <p style="font-size:12px;color:#cbd5e1;line-height:1.45;">Walk the map freely, inspect buildings, dial in touchscreen layout, and shoot practice targets.</p>
          </div>
          <button id="mm-play-practice" type="button" style="padding:11px;border-radius:9px;border:1px solid #475569;background:#1e293b;color:#fff;font-weight:800;cursor:pointer;">Explore Map</button>
        </div>
      </div>
    `;

    const sel = this.contentEl.querySelector('#mm-solo-map') as HTMLSelectElement;
    sel.addEventListener('change', () => {
      this.selectedMap = sel.value as MapId;
      localStorage.setItem(MAP_KEY, this.selectedMap);
      this.renderContent();
    });

    this.contentEl.querySelector('#mm-play-bots')!.addEventListener('click', () => {
      void this.runAction(async () => {
        await this.callbacks.onPlaySolo(this.selectedMap, 'bots');
        this.close();
      });
    });

    this.contentEl.querySelector('#mm-play-zombies')!.addEventListener('click', () => {
      void this.runAction(async () => {
        await this.callbacks.onPlaySolo(this.selectedMap, 'zombies');
        this.close();
      });
    });

    this.contentEl.querySelector('#mm-play-practice')!.addEventListener('click', () => {
      void this.runAction(async () => {
        await this.callbacks.onPlaySolo(this.selectedMap, 'practice');
        this.close();
      });
    });
  }

  private renderMultiplayerTab(): void {
    const mapOptions = Object.values(MAPS)
      .map(
        (m) =>
          `<option value="${m.id}" ${m.id === this.selectedMap ? 'selected' : ''}>${m.name}</option>`
      )
      .join('');
    const modeOptions = Object.values(GAME_MODES)
      .map(
        (m) =>
          `<option value="${m.id}" ${m.id === this.selectedMode ? 'selected' : ''}>${m.name} (${m.shortName})</option>`
      )
      .join('');

    this.contentEl.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">
        <label>
          <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;">Map</div>
          <select id="mm-mp-map" style="width:100%;padding:10px;border-radius:9px;border:1px solid #334155;background:#1e293b;color:#fff;font-weight:600;">${mapOptions}</select>
        </label>
        <label>
          <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;">Game Mode</div>
          <select id="mm-mp-mode" style="width:100%;padding:10px;border-radius:9px;border:1px solid #334155;background:#1e293b;color:#fff;font-weight:600;">${modeOptions}</select>
        </label>
      </div>

      <div style="font-size:12px;color:#94a3b8;margin-bottom:12px;">${GAME_MODES[this.selectedMode].description}</div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">
        <button id="mm-quick" type="button" style="padding:12px;border-radius:10px;border:none;background:#2563eb;color:#fff;font-weight:800;font-size:14px;cursor:pointer;">Quick Play</button>
        <button id="mm-private" type="button" style="padding:12px;border-radius:10px;border:1px solid #475569;background:#1e293b;color:#fff;font-weight:800;font-size:14px;cursor:pointer;">Create Private Match</button>
      </div>

      <div style="display:flex;gap:8px;margin-bottom:14px;">
        <input id="mm-code" type="text" maxlength="8" placeholder="Room Code (e.g. A1B2C)" style="flex:1;padding:10px;border-radius:9px;border:1px solid #334155;background:#1e293b;color:#fff;text-transform:uppercase;" />
        <button id="mm-join-code" type="button" style="padding:10px 16px;border-radius:9px;border:none;background:#0ea5e9;color:#fff;font-weight:700;cursor:pointer;">Join Code</button>
      </div>

      <div style="border-top:1px solid #1e293b;padding-top:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span style="font-size:13px;font-weight:700;">Public Matches</span>
          <button id="mm-refresh" type="button" style="background:transparent;border:none;color:#60a5fa;font-weight:600;cursor:pointer;">Refresh</button>
        </div>
        <div id="mm-rooms" style="display:grid;gap:6px;max-height:150px;overflow-y:auto;font-size:13px;color:#94a3b8;"></div>
      </div>
    `;

    const mapSel = this.contentEl.querySelector('#mm-mp-map') as HTMLSelectElement;
    const modeSel = this.contentEl.querySelector('#mm-mp-mode') as HTMLSelectElement;
    mapSel.addEventListener('change', () => {
      this.selectedMap = mapSel.value as MapId;
      localStorage.setItem(MAP_KEY, this.selectedMap);
    });
    modeSel.addEventListener('change', () => {
      this.selectedMode = modeSel.value as GameMode;
      localStorage.setItem(MODE_KEY, this.selectedMode);
      this.renderContent();
    });

    const callsign = () => this.progression.profile.callsign;
    this.contentEl.querySelector('#mm-quick')!.addEventListener('click', () => {
      void this.runAction(() =>
        this.callbacks.onQuickPlay(callsign(), this.selectedMap, this.selectedMode)
      );
    });
    this.contentEl.querySelector('#mm-private')!.addEventListener('click', () => {
      void this.runAction(() =>
        this.callbacks.onCreatePrivate(callsign(), this.selectedMap, this.selectedMode)
      );
    });
    this.contentEl.querySelector('#mm-join-code')!.addEventListener('click', () => {
      const code = (this.contentEl.querySelector('#mm-code') as HTMLInputElement).value.trim();
      if (!code) {
        this.statusEl.textContent = 'Enter a room code first.';
        return;
      }
      void this.runAction(() => this.callbacks.onJoinCode(callsign(), code));
    });
    this.contentEl.querySelector('#mm-refresh')!.addEventListener('click', () => {
      void this.refreshRooms();
    });

    const roomsEl = this.contentEl.querySelector('#mm-rooms') as HTMLDivElement;
    if (this.publicRooms.length === 0) {
      roomsEl.innerHTML = '<div>No public rooms active — click Quick Play or use PLAY tab for Bots/Zombies!</div>';
    } else {
      for (const r of this.publicRooms) {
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
          void this.runAction(() => this.callbacks.onJoinRoomId(callsign(), r.roomId));
        });
        row.appendChild(btn);
        roomsEl.appendChild(row);
      }
    }
  }

  private renderOperatorsTab(): void {
    const p = this.progression.profile;
    this.contentEl.innerHTML = `
      <label style="display:block;margin-bottom:14px;">
        <div style="font-size:12px;color:#94a3b8;margin-bottom:5px;font-weight:700;">OPERATOR CALLSIGN</div>
        <input id="mm-callsign" type="text" maxlength="16" value="${p.callsign}" style="width:100%;padding:11px 12px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;font-size:15px;font-weight:700;" />
      </label>
      <div style="font-size:12px;color:#94a3b8;margin-bottom:8px;font-weight:700;">UNIFORM STYLE</div>
      <div id="mm-styles" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;"></div>
    `;

    const input = this.contentEl.querySelector('#mm-callsign') as HTMLInputElement;
    input.addEventListener('input', () => {
      this.progression.setCallsign(input.value);
      this.render();
    });

    const grid = this.contentEl.querySelector('#mm-styles') as HTMLDivElement;
    for (const st of OPERATOR_STYLES) {
      const selected = p.operatorStyleId === st.id;
      const card = document.createElement('button');
      card.type = 'button';
      Object.assign(card.style, {
        padding: '12px',
        borderRadius: '10px',
        border: selected ? `2px solid ${st.accentCss}` : '1px solid #334155',
        background: selected ? 'rgba(30,41,59,0.95)' : '#1e293b',
        color: '#f8fafc',
        textAlign: 'left',
        cursor: 'pointer',
      });
      card.innerHTML = `
        <div style="width:28px;height:28px;border-radius:50%;background:${st.accentCss};margin-bottom:8px;"></div>
        <div style="font-weight:700;font-size:13px;">${st.name}</div>
      `;
      card.addEventListener('click', () => {
        this.callbacks.onUiClick();
        this.progression.setOperatorStyle(st.id);
        this.renderContent();
      });
      grid.appendChild(card);
    }
  }

  private renderProgressionTab(): void {
    const p = this.progression.profile;
    const needed = xpForLevel(p.level);
    const pct = Math.min(100, Math.round((p.xp / needed) * 100));

    const challengesHtml = p.challenges
      .map((c) => {
        const cpct = Math.min(100, Math.round((c.current / c.target) * 100));
        return `
        <div style="background:#1e293b;padding:10px 12px;border-radius:10px;">
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;margin-bottom:5px;">
            <span>${c.completed ? '✓ ' : ''}${c.title}</span>
            <span style="color:${c.completed ? '#4ade80' : '#facc15'};">${c.current}/${c.target} (+${c.xpReward} XP)</span>
          </div>
          <div style="height:6px;background:#0f172a;border-radius:4px;overflow:hidden;">
            <div style="height:100%;width:${cpct}%;background:${c.completed ? '#22c55e' : '#3b82f6'};"></div>
          </div>
        </div>`;
      })
      .join('');

    this.contentEl.innerHTML = `
      <div style="background:#1e293b;padding:14px;border-radius:12px;margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <span style="font-size:16px;font-weight:800;">Level ${p.level} — ${getRankTitle(p.level)}</span>
          <span style="font-size:13px;color:#60a5fa;font-weight:700;">${p.xp} / ${needed} XP</span>
        </div>
        <div style="height:10px;background:#0f172a;border-radius:6px;overflow:hidden;">
          <div style="height:100%;width:${pct}%;background:linear-gradient(90deg,#2563eb,#60a5fa);"></div>
        </div>
        <div style="font-size:11px;color:#94a3b8;margin-top:6px;">Saved locally in this browser (Guest Progression).</div>
      </div>

      <div style="font-size:12px;color:#94a3b8;font-weight:700;margin-bottom:8px;">ACTIVE CHALLENGES</div>
      <div style="display:grid;gap:8px;">${challengesHtml}</div>
    `;
  }

  private renderProfileTab(): void {
    const p = this.progression.profile;
    const kd = p.deaths > 0 ? (p.kills / p.deaths).toFixed(2) : p.kills.toFixed(2);
    const weaponRows = (Object.keys(SHARED_WEAPONS) as WeaponId[])
      .map(
        (id) => `
        <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #1e293b;font-size:13px;">
          <span>${SHARED_WEAPONS[id].name}</span>
          <span style="color:#60a5fa;font-weight:700;">${p.weaponKills[id] ?? 0} kills</span>
        </div>`
      )
      .join('');

    this.contentEl.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin-bottom:16px;">
        <div style="background:#1e293b;padding:12px;border-radius:10px;text-align:center;"><div style="font-size:22px;font-weight:800;color:#60a5fa;">${p.kills}</div><div style="font-size:11px;color:#94a3b8;">Eliminations</div></div>
        <div style="background:#1e293b;padding:12px;border-radius:10px;text-align:center;"><div style="font-size:22px;font-weight:800;color:#f87171;">${p.headshots}</div><div style="font-size:11px;color:#94a3b8;">Headshots</div></div>
        <div style="background:#1e293b;padding:12px;border-radius:10px;text-align:center;"><div style="font-size:22px;font-weight:800;color:#4ade80;">${kd}</div><div style="font-size:11px;color:#94a3b8;">K/D Ratio</div></div>
        <div style="background:#1e293b;padding:12px;border-radius:10px;text-align:center;"><div style="font-size:22px;font-weight:800;color:#a3e635;">${p.bestZombieWave}</div><div style="font-size:11px;color:#94a3b8;">Best Zombie Wave</div></div>
      </div>

      <div style="font-size:12px;color:#94a3b8;font-weight:700;margin-bottom:6px;">WEAPON CAREER STATS</div>
      <div style="background:#1e293b;padding:8px 14px;border-radius:10px;">${weaponRows}</div>
    `;
  }
}
