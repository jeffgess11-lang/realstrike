import {
  ATTACHMENTS,
  type AttachmentSlot,
  computeWeaponStats,
  getDefaultLoadout,
  type LoadoutSelection,
  SHARED_WEAPONS,
  type WeaponId,
} from '@realstrike/shared';

const LOADOUT_KEY = 'realstrike_loadout_v1';

export function loadSavedLoadout(): LoadoutSelection {
  const defaults = getDefaultLoadout();
  try {
    const raw = localStorage.getItem(LOADOUT_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<LoadoutSelection>;
    return {
      primaryId:
        parsed.primaryId && parsed.primaryId in SHARED_WEAPONS
          ? parsed.primaryId
          : defaults.primaryId,
      secondaryId:
        parsed.secondaryId && parsed.secondaryId in SHARED_WEAPONS
          ? parsed.secondaryId
          : defaults.secondaryId,
      attachments: {
        ...defaults.attachments,
        ...(parsed.attachments ?? {}),
      },
    };
  } catch {
    return defaults;
  }
}

export function saveLoadout(loadout: LoadoutSelection): void {
  try {
    localStorage.setItem(LOADOUT_KEY, JSON.stringify(loadout));
  } catch {
    // Ignore storage quota errors
  }
}

const PRIMARY_IDS: WeaponId[] = ['m4a1', 'mp5', 'm870', 'ax50', 'm249'];
const SLOTS: Array<{ slot: AttachmentSlot; label: string }> = [
  { slot: 'optic', label: 'Optic' },
  { slot: 'muzzle', label: 'Muzzle / Barrel' },
  { slot: 'grip', label: 'Underbarrel Grip' },
  { slot: 'magazine', label: 'Magazine' },
  { slot: 'stock', label: 'Stock' },
];

export class LoadoutModal {
  private readonly backdrop: HTMLDivElement;
  private readonly bodyEl: HTMLDivElement;
  public isOpen = false;
  private editingSlot: 'primary' | 'secondary' = 'primary';

  constructor(
    private loadout: LoadoutSelection,
    private readonly onApply: (loadout: LoadoutSelection) => void,
    private readonly onClose: () => void
  ) {
    this.backdrop = document.createElement('div');
    Object.assign(this.backdrop.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '42',
      background: 'rgba(6, 10, 18, 0.84)',
      backdropFilter: 'blur(8px)',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '16px',
    });

    const card = document.createElement('div');
    Object.assign(card.style, {
      width: 'min(680px, 100%)',
      maxHeight: '92vh',
      overflowY: 'auto',
      background: '#0f172a',
      border: '1px solid rgba(255,255,255,0.16)',
      borderRadius: '16px',
      padding: '20px',
      color: '#f8fafc',
      fontSize: '14px',
    });

    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <div>
          <h2 style="font-size:20px;font-weight:800;">Loadout &amp; Gunsmith</h2>
          <div style="font-size:12px;color:#94a3b8;">Every attachment changes real weapon handling &amp; ballistics</div>
        </div>
        <button id="ld-close" type="button" style="background:#2563eb;color:#fff;border:none;border-radius:8px;padding:9px 16px;font-weight:700;cursor:pointer;">Equip &amp; Close</button>
      </div>
      <div id="ld-body"></div>
    `;

    this.backdrop.appendChild(card);
    document.body.appendChild(this.backdrop);
    this.bodyEl = card.querySelector('#ld-body') as HTMLDivElement;

    card.querySelector('#ld-close')!.addEventListener('click', () => this.close());
    this.render();
  }

  public open(): void {
    this.isOpen = true;
    this.backdrop.style.display = 'flex';
    this.render();
  }

  public close(): void {
    this.isOpen = false;
    this.backdrop.style.display = 'none';
    saveLoadout(this.loadout);
    this.onApply(this.loadout);
    this.onClose();
  }

  private render(): void {
    const activeId =
      this.editingSlot === 'primary' ? this.loadout.primaryId : this.loadout.secondaryId;
    const base = SHARED_WEAPONS[activeId];
    const attMap = this.loadout.attachments[activeId] ?? {};
    const stats = computeWeaponStats(activeId, attMap);

    this.bodyEl.innerHTML = `
      <div style="display:flex;gap:8px;margin-bottom:12px;">
        <button id="ld-tab-pri" type="button" style="flex:1;padding:10px;border-radius:8px;border:1px solid #334155;background:${this.editingSlot === 'primary' ? '#2563eb' : '#1e293b'};color:#fff;font-weight:700;cursor:pointer;">Primary: ${SHARED_WEAPONS[this.loadout.primaryId].name}</button>
        <button id="ld-tab-sec" type="button" style="flex:1;padding:10px;border-radius:8px;border:1px solid #334155;background:${this.editingSlot === 'secondary' ? '#2563eb' : '#1e293b'};color:#fff;font-weight:700;cursor:pointer;">Secondary: ${SHARED_WEAPONS[this.loadout.secondaryId].name}</button>
      </div>
      <div id="ld-weapons" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
        <div id="ld-slots" style="display:grid;gap:8px;"></div>
        <div id="ld-stats" style="background:#1e293b;border-radius:12px;padding:12px;display:grid;gap:8px;align-content:start;"></div>
      </div>
    `;

    this.bodyEl.querySelector('#ld-tab-pri')!.addEventListener('click', () => {
      this.editingSlot = 'primary';
      this.render();
    });
    this.bodyEl.querySelector('#ld-tab-sec')!.addEventListener('click', () => {
      this.editingSlot = 'secondary';
      this.render();
    });

    const weaponsEl = this.bodyEl.querySelector('#ld-weapons') as HTMLDivElement;
    const list: WeaponId[] = this.editingSlot === 'primary' ? PRIMARY_IDS : ['p226'];
    for (const id of list) {
      const w = SHARED_WEAPONS[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `${w.name} (${w.category.replace('_', ' ').toUpperCase()})`;
      Object.assign(btn.style, {
        padding: '8px 12px',
        borderRadius: '8px',
        border: id === activeId ? '2px solid #60a5fa' : '1px solid #334155',
        background: id === activeId ? 'rgba(37,99,235,0.3)' : '#1e293b',
        color: '#f8fafc',
        fontWeight: '600',
        fontSize: '12px',
        cursor: 'pointer',
      });
      btn.addEventListener('click', () => {
        if (this.editingSlot === 'primary') this.loadout.primaryId = id;
        else this.loadout.secondaryId = id;
        saveLoadout(this.loadout);
        this.render();
      });
      weaponsEl.appendChild(btn);
    }

    const slotsEl = this.bodyEl.querySelector('#ld-slots') as HTMLDivElement;
    for (const { slot, label } of SLOTS) {
      const wrap = document.createElement('label');
      Object.assign(wrap.style, {
        display: 'grid',
        gap: '4px',
        background: '#1e293b',
        padding: '8px 10px',
        borderRadius: '8px',
      });
      const title = document.createElement('span');
      title.style.fontSize = '12px';
      title.style.color = '#94a3b8';
      title.textContent = label;

      const select = document.createElement('select');
      Object.assign(select.style, {
        padding: '7px',
        borderRadius: '6px',
        background: '#0f172a',
        color: '#f8fafc',
        border: '1px solid #334155',
        fontSize: '13px',
      });

      const options = Object.values(ATTACHMENTS).filter((a) => a.slot === slot);
      const currentAttId = attMap[slot] ?? options[0]?.id;
      for (const opt of options) {
        const o = document.createElement('option');
        o.value = opt.id;
        o.textContent = `${opt.name} — ${opt.description}`;
        if (opt.id === currentAttId) o.selected = true;
        select.appendChild(o);
      }

      select.addEventListener('change', () => {
        this.loadout.attachments[activeId] = {
          ...(this.loadout.attachments[activeId] ?? {}),
          [slot]: select.value,
        };
        saveLoadout(this.loadout);
        this.render();
      });

      wrap.append(title, select);
      slotsEl.appendChild(wrap);
    }

    const statsEl = this.bodyEl.querySelector('#ld-stats') as HTMLDivElement;
    const renderStat = (
      label: string,
      val: number,
      baseVal: number,
      maxVal: number,
      unit = '',
      lowerIsBetter = false
    ): string => {
      const pct = Math.min(100, Math.round((val / maxVal) * 100));
      const diff = val - baseVal;
      const better = lowerIsBetter ? diff < -0.001 : diff > 0.001;
      const worse = lowerIsBetter ? diff > 0.001 : diff < -0.001;
      const color = better ? '#4ade80' : worse ? '#f87171' : '#60a5fa';
      return `
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px;">
            <span>${label}</span>
            <span style="color:${color};font-weight:700;">${val}${unit}</span>
          </div>
          <div style="height:6px;background:#0f172a;border-radius:4px;overflow:hidden;">
            <div style="height:100%;width:${pct}%;background:${color};"></div>
          </div>
        </div>
      `;
    };

    const dmgDisplay = stats.pellets > 1 ? stats.damage * stats.pellets : stats.damage;
    const baseDmgDisplay = base.pellets > 1 ? base.damage * base.pellets : base.damage;

    statsEl.innerHTML = `
      <div style="font-weight:700;font-size:14px;margin-bottom:2px;">${stats.name}</div>
      ${renderStat('Damage', dmgDisplay, baseDmgDisplay, 140)}
      ${renderStat('Fire Rate', stats.fireRateRpm, base.fireRateRpm, 950, ' RPM')}
      ${renderStat('Range', stats.range, base.range, 180, 'm')}
      ${renderStat('Magazine', stats.magSize, base.magSize, 110)}
      ${renderStat('Reload Time', stats.reloadTime, base.reloadTime, 3.5, 's', true)}
      ${renderStat('ADS Speed', Number(stats.adsSpeed.toFixed(1)), Number(base.adsSpeed.toFixed(1)), 22)}
      ${renderStat('Recoil Kick', Number((stats.recoilPitch * 1000).toFixed(1)), Number((base.recoilPitch * 1000).toFixed(1)), 90, '', true)}
      ${renderStat('Mobility', Math.round(stats.moveSpeedMult * 100), Math.round(base.moveSpeedMult * 100), 115, '%')}
    `;
  }
}
