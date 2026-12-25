import {
  GAME_MODES,
  type KillfeedMessage,
  type MatchOverMessage,
  type RoundOverMessage,
} from '@realstrike/shared';
import type { RemotePlayerSnapshot, RoomStateSnapshot } from '../multiplayer/NetworkClient.ts';

export class MatchHud {
  private readonly topBanner: HTMLDivElement;
  private readonly objectiveBar: HTMLDivElement;
  private readonly plantBtn: HTMLButtonElement;
  private readonly healthHud: HTMLDivElement;
  private readonly killfeedEl: HTMLDivElement;
  private readonly elimBanner: HTMLDivElement;
  private readonly respawnOverlay: HTMLDivElement;
  private readonly matchOverOverlay: HTMLDivElement;
  private readonly scoreboardOverlay: HTMLDivElement;
  private readonly scoreboardTitle: HTMLHeadingElement;
  private readonly scoreboardBody: HTMLTableSectionElement;
  private readonly damageFlash: HTMLDivElement;

  private elimTimeout?: number;
  private damageTimeout?: number;

  constructor(onObjectiveHoldChange?: (active: boolean) => void) {
    this.topBanner = document.createElement('div');
    Object.assign(this.topBanner.style, {
      position: 'fixed',
      top: 'max(12px, env(safe-area-inset-top))',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '12',
      background: 'rgba(10, 12, 16, 0.82)',
      border: '1px solid rgba(255,255,255,0.16)',
      borderRadius: '10px',
      padding: '6px 14px',
      fontSize: '13px',
      fontWeight: '700',
      display: 'none',
      gap: '14px',
      alignItems: 'center',
      pointerEvents: 'none',
      whiteSpace: 'nowrap',
    });
    document.body.appendChild(this.topBanner);

    // Objective status strip (Domination A/B/C or S&D bomb progress)
    this.objectiveBar = document.createElement('div');
    Object.assign(this.objectiveBar.style, {
      position: 'fixed',
      top: 'calc(max(12px, env(safe-area-inset-top)) + 42px)',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '12',
      display: 'none',
      gap: '8px',
      alignItems: 'center',
      pointerEvents: 'none',
    });
    document.body.appendChild(this.objectiveBar);

    // Touch-friendly S&D Plant / Defuse hold button
    this.plantBtn = document.createElement('button');
    this.plantBtn.type = 'button';
    Object.assign(this.plantBtn.style, {
      position: 'fixed',
      bottom: 'calc(max(16px, env(safe-area-inset-bottom)) + 56px)',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '24',
      background: 'rgba(234, 179, 8, 0.92)',
      color: '#0f172a',
      border: '2px solid #fef08a',
      borderRadius: '10px',
      padding: '10px 18px',
      fontSize: '14px',
      fontWeight: '800',
      display: 'none',
      cursor: 'pointer',
      touchAction: 'none',
    });
    if (onObjectiveHoldChange) {
      const start = (e: Event) => {
        e.preventDefault();
        onObjectiveHoldChange(true);
      };
      const stop = (e: Event) => {
        e.preventDefault();
        onObjectiveHoldChange(false);
      };
      this.plantBtn.addEventListener('touchstart', start, { passive: false });
      this.plantBtn.addEventListener('touchend', stop, { passive: false });
      this.plantBtn.addEventListener('touchcancel', stop, { passive: false });
      this.plantBtn.addEventListener('mousedown', start);
      this.plantBtn.addEventListener('mouseup', stop);
      this.plantBtn.addEventListener('mouseleave', stop);
    }
    document.body.appendChild(this.plantBtn);

    this.healthHud = document.createElement('div');
    Object.assign(this.healthHud.style, {
      position: 'fixed',
      bottom: 'max(16px, env(safe-area-inset-bottom))',
      left: 'max(16px, env(safe-area-inset-left))',
      zIndex: '12',
      background: 'rgba(10, 12, 16, 0.78)',
      border: '1px solid rgba(255,255,255,0.16)',
      borderRadius: '10px',
      padding: '8px 14px',
      minWidth: '150px',
      display: 'none',
      pointerEvents: 'none',
    });
    document.body.appendChild(this.healthHud);

    this.killfeedEl = document.createElement('div');
    Object.assign(this.killfeedEl.style, {
      position: 'fixed',
      top: 'calc(max(12px, env(safe-area-inset-top)) + 48px)',
      right: 'max(12px, env(safe-area-inset-right))',
      zIndex: '12',
      display: 'grid',
      gap: '4px',
      justifyItems: 'end',
      pointerEvents: 'none',
    });
    document.body.appendChild(this.killfeedEl);

    this.elimBanner = document.createElement('div');
    Object.assign(this.elimBanner.style, {
      position: 'fixed',
      top: '24%',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '14',
      background: 'rgba(239, 68, 68, 0.9)',
      color: '#fff',
      padding: '8px 18px',
      borderRadius: '8px',
      fontWeight: '800',
      fontSize: '15px',
      display: 'none',
      pointerEvents: 'none',
    });
    document.body.appendChild(this.elimBanner);

    this.damageFlash = document.createElement('div');
    Object.assign(this.damageFlash.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '9',
      boxShadow: 'inset 0 0 90px rgba(239, 68, 68, 0.75)',
      opacity: '0',
      pointerEvents: 'none',
      transition: 'opacity 0.12s ease-out',
    });
    document.body.appendChild(this.damageFlash);

    this.respawnOverlay = document.createElement('div');
    Object.assign(this.respawnOverlay.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '18',
      background: 'rgba(127, 29, 29, 0.45)',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: '24px',
      fontWeight: '800',
      pointerEvents: 'none',
    });
    this.respawnOverlay.textContent = 'ELIMINATED — Respawning...';
    document.body.appendChild(this.respawnOverlay);

    this.matchOverOverlay = document.createElement('div');
    Object.assign(this.matchOverOverlay.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '22',
      background: 'rgba(8, 12, 20, 0.78)',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'column',
      gap: '8px',
      textAlign: 'center',
      pointerEvents: 'none',
    });
    document.body.appendChild(this.matchOverOverlay);

    this.scoreboardOverlay = document.createElement('div');
    Object.assign(this.scoreboardOverlay.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '30',
      background: 'rgba(8, 12, 20, 0.72)',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '16px',
      pointerEvents: 'none',
    });
    this.scoreboardOverlay.innerHTML = `
      <div style="width:min(680px,100%);background:#0f172a;border:1px solid rgba(255,255,255,0.18);border-radius:14px;padding:18px;">
        <h2 id="rs-sb-title" style="font-size:18px;margin-bottom:10px;">Scoreboard</h2>
        <table style="width:100%;border-collapse:collapse;font-size:14px;text-align:left;">
          <thead>
            <tr style="color:#94a3b8;border-bottom:1px solid #1e293b;">
              <th style="padding:6px;">Player</th>
              <th style="padding:6px;">Team</th>
              <th style="padding:6px;">Kills</th>
              <th style="padding:6px;">Deaths</th>
              <th style="padding:6px;">Assists</th>
              <th style="padding:6px;">Score</th>
              <th style="padding:6px;">Ping</th>
            </tr>
          </thead>
          <tbody id="rs-sb-body"></tbody>
        </table>
      </div>
    `;
    this.scoreboardTitle = this.scoreboardOverlay.querySelector('#rs-sb-title') as HTMLHeadingElement;
    this.scoreboardBody = this.scoreboardOverlay.querySelector('#rs-sb-body') as HTMLTableSectionElement;
    document.body.appendChild(this.scoreboardOverlay);
  }

  public setMultiplayerActive(active: boolean): void {
    this.topBanner.style.display = active ? 'flex' : 'none';
    this.healthHud.style.display = active ? 'block' : 'none';
    if (!active) {
      this.objectiveBar.style.display = 'none';
      this.plantBtn.style.display = 'none';
      this.respawnOverlay.style.display = 'none';
      this.matchOverOverlay.style.display = 'none';
      this.killfeedEl.innerHTML = '';
    }
  }

  public updateSoloHud(
    mode: 'practice' | 'bots' | 'zombies',
    hp: number,
    alive: boolean,
    kills: number,
    wave: number,
    remaining: number
  ): void {
    const show = mode !== 'practice';
    this.topBanner.style.display = show ? 'flex' : 'none';
    this.healthHud.style.display = show ? 'block' : 'none';
    this.objectiveBar.style.display = 'none';
    this.plantBtn.style.display = 'none';
    if (!show) {
      this.respawnOverlay.style.display = 'none';
      return;
    }

    if (mode === 'zombies') {
      this.topBanner.innerHTML = `
        <span style="color:#a3e635;">ZOMBIES</span>
        <span style="font-size:16px;color:#facc15;">WAVE ${wave}</span>
        <span>Infected Left: ${remaining}</span>
        <span style="color:#60a5fa;">Kills: ${kills}</span>
      `;
    } else {
      this.topBanner.innerHTML = `
        <span style="color:#60a5fa;">BOT SKIRMISH</span>
        <span>Active Bots: ${remaining}</span>
        <span style="color:#4ade80;">Eliminations: ${kills}</span>
      `;
    }

    const hpPct = Math.max(0, Math.min(100, Math.round(hp)));
    const hpColor = hpPct > 40 ? '#22c55e' : '#ef4444';
    this.healthHud.innerHTML = `
      <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;margin-bottom:4px;">
        <span>HP ${hpPct}</span><span style="color:#94a3b8;">SOLO</span>
      </div>
      <div style="height:8px;background:#334155;border-radius:4px;overflow:hidden;">
        <div style="height:100%;width:${hpPct}%;background:${hpColor};"></div>
      </div>
    `;
    this.respawnOverlay.textContent =
      mode === 'zombies'
        ? `OVERRUN ON WAVE ${wave} — Restarting Wave 1...`
        : 'ELIMINATED — Respawning...';
    this.respawnOverlay.style.display = alive ? 'none' : 'flex';
  }

  public setScoreboardVisible(visible: boolean): void {
    this.scoreboardOverlay.style.display = visible ? 'flex' : 'none';
  }

  public showElimination(victimName: string, isHeadshot: boolean): void {
    this.elimBanner.textContent = isHeadshot
      ? `HEADSHOT ELIMINATION • ${victimName}`
      : `ELIMINATED • ${victimName}`;
    this.elimBanner.style.display = 'block';
    if (this.elimTimeout) window.clearTimeout(this.elimTimeout);
    this.elimTimeout = window.setTimeout(() => {
      this.elimBanner.style.display = 'none';
    }, 1800);
  }

  public showRoundOver(msg: RoundOverMessage): void {
    const teamLabel = msg.winnerTeam === 1 ? 'TEAM ALPHA (ATTACKERS)' : 'TEAM BRAVO (DEFENDERS)';
    const reasonMap: Record<RoundOverMessage['reason'], string> = {
      eliminated: 'Enemy squad eliminated',
      bomb_detonated: 'Objective detonated',
      bomb_defused: 'Objective defused',
      time_expired: 'Round timer expired',
    };
    this.elimBanner.textContent = `ROUND ${msg.roundNumber}: ${teamLabel} WINS (${reasonMap[msg.reason]})`;
    this.elimBanner.style.display = 'block';
    if (this.elimTimeout) window.clearTimeout(this.elimTimeout);
    this.elimTimeout = window.setTimeout(() => {
      this.elimBanner.style.display = 'none';
    }, 3600);
  }

  public showDamageFlash(): void {
    this.damageFlash.style.opacity = '1';
    if (this.damageTimeout) window.clearTimeout(this.damageTimeout);
    this.damageTimeout = window.setTimeout(() => {
      this.damageFlash.style.opacity = '0';
    }, 150);
  }

  public pushKillfeed(msg: KillfeedMessage): void {
    const item = document.createElement('div');
    Object.assign(item.style, {
      background: 'rgba(10, 12, 16, 0.78)',
      border: '1px solid rgba(255,255,255,0.12)',
      borderRadius: '6px',
      padding: '4px 10px',
      fontSize: '12px',
    });
    const hs = msg.isHeadshot ? ' [HS]' : '';
    item.textContent = `${msg.killerName} ▸ ${msg.victimName}${hs}`;
    this.killfeedEl.prepend(item);
    while (this.killfeedEl.children.length > 5) {
      this.killfeedEl.lastElementChild?.remove();
    }
    window.setTimeout(() => item.remove(), 5000);
  }

  public showMatchOver(msg: MatchOverMessage): void {
    this.matchOverOverlay.innerHTML = `
      <div style="font-size:32px;font-weight:800;color:#facc15;">MATCH COMPLETE</div>
      <div style="font-size:20px;font-weight:700;">Winner: ${msg.winnerName}</div>
      <div style="font-size:14px;color:#cbd5e1;">Next match starting in a few seconds...</div>
    `;
    this.matchOverOverlay.style.display = 'flex';
  }

  public updateFromState(
    state: RoomStateSnapshot,
    localId: string,
    localPingMs: number
  ): void {
    const modeDef = GAME_MODES[state.mode] ?? GAME_MODES.ffa;
    const displaySecs =
      state.mode === 'snd' && state.bombState === 'planted'
        ? Math.ceil(state.bombTimer)
        : Math.ceil(state.timeRemaining);
    const mm = String(Math.floor(displaySecs / 60)).padStart(2, '0');
    const ss = String(displaySecs % 60).padStart(2, '0');
    const codeLabel = state.isPrivate ? `Code: ${state.roomCode}` : `Room: ${state.roomCode}`;
    const pingColor = localPingMs < 70 ? '#4ade80' : localPingMs < 140 ? '#facc15' : '#ef4444';

    const scoreHtml = modeDef.teamBased
      ? `<span style="color:#60a5fa;">ALPHA ${state.team1Score}</span><span style="color:#64748b;">-</span><span style="color:#f87171;">${state.team2Score} BRAVO</span>`
      : `<span>${modeDef.shortName}</span>`;

    const timerColor =
      state.mode === 'snd' && state.bombState === 'planted' ? '#ef4444' : '#60a5fa';
    const roundTag = state.mode === 'snd' ? `<span style="color:#facc15;">R${state.roundNumber}</span>` : '';

    this.topBanner.innerHTML = `
      ${scoreHtml}
      ${roundTag}
      <span style="font-size:16px;color:${timerColor};">${mm}:${ss}</span>
      <span style="color:#cbd5e1;">${codeLabel}</span>
      <span style="color:${pingColor};">${localPingMs} ms</span>
    `;

    if (state.phase === 'playing') {
      this.matchOverOverlay.style.display = 'none';
    }

    const me = state.players.get(localId);

    // Objective pills for Domination & S&D
    if (state.mode === 'domination' && state.objectives.length > 0) {
      this.objectiveBar.style.display = 'flex';
      this.objectiveBar.innerHTML = state.objectives
        .map((o) => {
          const bg = o.contested
            ? '#eab308'
            : o.ownerTeam === 1
              ? '#2563eb'
              : o.ownerTeam === 2
                ? '#dc2626'
                : 'rgba(30,41,59,0.85)';
          const status = o.contested ? 'CONTESTED' : `${Math.round(Math.abs(o.progress))}%`;
          return `<div style="background:${bg};color:#fff;padding:4px 10px;border-radius:8px;font-size:12px;font-weight:800;border:1px solid rgba(255,255,255,0.22);">${o.id} • ${status}</div>`;
        })
        .join('');
      this.plantBtn.style.display = 'none';
    } else if (state.mode === 'snd') {
      this.objectiveBar.style.display = 'flex';
      const bombText =
        state.bombState === 'planted'
          ? `BOMB PLANTED AT SITE ${state.bombSite} (${Math.ceil(state.bombTimer)}s)`
          : me?.team === 1
            ? 'ATTACKERS: Plant at Site A or B'
            : 'DEFENDERS: Protect Sites A & B';
      const pct = Math.round(state.bombActionProgress * 100);
      const progBar =
        pct > 0
          ? `<div style="width:120px;height:6px;background:#1e293b;border-radius:4px;overflow:hidden;"><div style="height:100%;width:${pct}%;background:#facc15;"></div></div>`
          : '';
      this.objectiveBar.innerHTML = `<div style="background:rgba(15,23,42,0.86);color:#f8fafc;padding:5px 12px;border-radius:8px;font-size:12px;font-weight:700;display:flex;align-items:center;gap:8px;border:1px solid rgba(255,255,255,0.18);">${bombText}${progBar}</div>`;

      // Show Plant/Defuse button when player is alive inside an eligible bomb site
      let canInteract = false;
      let actionLabel = '';
      if (me && me.alive && state.phase === 'playing') {
        for (const site of state.objectives) {
          const dist = Math.hypot(me.x - site.x, me.z - site.z);
          if (dist <= site.radius) {
            if (me.team === 1 && state.bombState === 'none') {
              canInteract = true;
              actionLabel = `HOLD [E] / TAP TO PLANT SITE ${site.id}`;
            } else if (me.team === 2 && state.bombState === 'planted' && state.bombSite === site.id) {
              canInteract = true;
              actionLabel = `HOLD [E] / TAP TO DEFUSE SITE ${site.id}`;
            }
          }
        }
      }
      this.plantBtn.style.display = canInteract ? 'block' : 'none';
      if (canInteract) this.plantBtn.textContent = actionLabel;
    } else {
      this.objectiveBar.style.display = 'none';
      this.plantBtn.style.display = 'none';
    }

    if (me) {
      const hpPct = Math.max(0, Math.min(100, me.hp));
      const hpColor = hpPct > 40 ? '#22c55e' : '#ef4444';
      const teamBadge =
        me.team === 1
          ? '<span style="color:#60a5fa;">ALPHA</span>'
          : me.team === 2
            ? '<span style="color:#f87171;">BRAVO</span>'
            : '<span>FFA</span>';
      this.healthHud.innerHTML = `
        <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;margin-bottom:4px;">
          <span>HP ${me.hp}</span>${teamBadge}
        </div>
        <div style="height:8px;background:#334155;border-radius:4px;overflow:hidden;">
          <div style="height:100%;width:${hpPct}%;background:${hpColor};"></div>
        </div>
      `;
      this.respawnOverlay.textContent =
        state.mode === 'snd'
          ? 'ELIMINATED — Spectating until next round...'
          : 'ELIMINATED — Respawning...';
      this.respawnOverlay.style.display = me.alive ? 'none' : 'flex';
    }

    this.scoreboardTitle.textContent = `Scoreboard — ${modeDef.name}`;
    const sorted: RemotePlayerSnapshot[] = [...state.players.values()].sort(
      (a, b) => a.team - b.team || b.score - a.score || b.kills - a.kills
    );
    this.scoreboardBody.innerHTML = sorted
      .map((p) => {
        const teamTxt =
          p.team === 1
            ? '<span style="color:#60a5fa;font-weight:700;">Alpha</span>'
            : p.team === 2
              ? '<span style="color:#f87171;font-weight:700;">Bravo</span>'
              : '<span style="color:#94a3b8;">FFA</span>';
        return `
      <tr style="border-bottom:1px solid #1e293b;${p.id === localId ? 'background:rgba(37,99,235,0.22);font-weight:700;' : ''}">
        <td style="padding:6px;">${p.name}</td>
        <td style="padding:6px;">${teamTxt}</td>
        <td style="padding:6px;">${p.kills}</td>
        <td style="padding:6px;">${p.deaths}</td>
        <td style="padding:6px;">${p.assists}</td>
        <td style="padding:6px;">${p.score}</td>
        <td style="padding:6px;">${p.pingMs} ms</td>
      </tr>`;
      })
      .join('');
  }
}
