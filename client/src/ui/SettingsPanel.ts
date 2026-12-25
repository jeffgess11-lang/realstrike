import type { GraphicsPreset } from '@realstrike/shared';
import {
  type ControlSettings,
  getDefaultControlSettings,
  saveControlSettings,
} from '../controls/TouchSettings.ts';
import {
  detectRecommendedPreset,
  type GraphicsConfig,
  saveGraphicsConfig,
} from '../rendering/PerformanceManager.ts';

export interface SettingsCallbacks {
  onSettingsChanged: (settings: ControlSettings) => void;
  onGraphicsChanged: (graphics: GraphicsConfig) => void;
  onEnterLayoutEdit: () => void;
  onClose: () => void;
}

export class SettingsPanel {
  private readonly backdrop: HTMLDivElement;
  public isOpen = false;

  constructor(
    private settings: ControlSettings,
    private graphics: GraphicsConfig,
    private readonly callbacks: SettingsCallbacks
  ) {
    this.backdrop = document.createElement('div');
    Object.assign(this.backdrop.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '40',
      background: 'rgba(6, 10, 18, 0.78)',
      backdropFilter: 'blur(6px)',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '16px',
    });

    const card = document.createElement('div');
    Object.assign(card.style, {
      width: 'min(480px, 100%)',
      maxHeight: '90vh',
      overflowY: 'auto',
      background: '#0f172a',
      border: '1px solid rgba(255,255,255,0.16)',
      borderRadius: '14px',
      padding: '18px 20px',
      color: '#f8fafc',
      fontSize: '14px',
    });

    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <h2 style="font-size:18px;font-weight:700;">Controls &amp; HUD Settings</h2>
        <button id="rs-close-settings" type="button" style="background:#1e293b;color:#fff;border:1px solid #334155;border-radius:8px;padding:8px 14px;font-weight:600;cursor:pointer;">Done</button>
      </div>
      <div id="rs-settings-body" style="display:grid;gap:12px;"></div>
    `;

    this.backdrop.appendChild(card);
    document.body.appendChild(this.backdrop);

    const closeBtn = card.querySelector('#rs-close-settings') as HTMLButtonElement;
    closeBtn.addEventListener('click', () => this.close());

    this.renderBody(card.querySelector('#rs-settings-body') as HTMLDivElement);
  }

  public open(): void {
    this.isOpen = true;
    this.backdrop.style.display = 'flex';
  }

  public close(): void {
    this.isOpen = false;
    this.backdrop.style.display = 'none';
    this.callbacks.onClose();
  }

  private renderBody(container: HTMLDivElement): void {
    container.innerHTML = '';

    const addSlider = (
      label: string,
      min: number,
      max: number,
      step: number,
      value: number,
      format: (v: number) => string,
      onChange: (v: number) => void
    ): void => {
      const row = document.createElement('label');
      Object.assign(row.style, {
        display: 'grid',
        gap: '6px',
        background: 'rgba(30,41,59,0.55)',
        padding: '10px 12px',
        borderRadius: '10px',
      });
      const top = document.createElement('div');
      top.style.display = 'flex';
      top.style.justifyContent = 'space-between';
      const title = document.createElement('span');
      title.textContent = label;
      const valEl = document.createElement('span');
      valEl.style.color = '#60a5fa';
      valEl.style.fontWeight = '600';
      valEl.textContent = format(value);
      top.append(title, valEl);

      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(value);
      input.style.width = '100%';
      input.style.height = '28px';
      input.addEventListener('input', () => {
        const next = Number(input.value);
        valEl.textContent = format(next);
        onChange(next);
        saveControlSettings(this.settings);
        this.callbacks.onSettingsChanged(this.settings);
      });

      row.append(top, input);
      container.appendChild(row);
    };

    const addToggle = (
      label: string,
      checked: boolean,
      onChange: (v: boolean) => void
    ): void => {
      const row = document.createElement('label');
      Object.assign(row.style, {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        background: 'rgba(30,41,59,0.55)',
        padding: '12px',
        borderRadius: '10px',
        cursor: 'pointer',
      });
      const title = document.createElement('span');
      title.textContent = label;
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = checked;
      input.style.width = '22px';
      input.style.height = '22px';
      input.addEventListener('change', () => {
        onChange(input.checked);
        saveControlSettings(this.settings);
        this.callbacks.onSettingsChanged(this.settings);
      });
      row.append(title, input);
      container.appendChild(row);
    };

    // Graphics Preset selector (LOW / MEDIUM / HIGH)
    const gfxRow = document.createElement('div');
    Object.assign(gfxRow.style, {
      display: 'grid',
      gap: '6px',
      background: 'rgba(30,41,59,0.55)',
      padding: '10px 12px',
      borderRadius: '10px',
    });
    const recommended = detectRecommendedPreset();
    gfxRow.innerHTML = `<div style="display:flex;justify-content:space-between;"><span>Graphics Preset</span><span style="color:#94a3b8;font-size:12px;">Recommended: ${recommended}</span></div>`;
    const presetBtns = document.createElement('div');
    presetBtns.style.display = 'grid';
    presetBtns.style.gridTemplateColumns = 'repeat(3, 1fr)';
    presetBtns.style.gap = '6px';
    for (const p of ['LOW', 'MEDIUM', 'HIGH'] as GraphicsPreset[]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = p;
      const active = this.graphics.preset === p;
      Object.assign(b.style, {
        padding: '8px',
        borderRadius: '8px',
        border: active ? '2px solid #60a5fa' : '1px solid #475569',
        background: active ? '#2563eb' : '#0f172a',
        color: '#fff',
        fontWeight: '700',
        cursor: 'pointer',
      });
      b.addEventListener('click', () => {
        this.graphics.preset = p;
        saveGraphicsConfig(this.graphics);
        this.renderBody(container);
        this.callbacks.onGraphicsChanged(this.graphics);
      });
      presetBtns.appendChild(b);
    }
    gfxRow.appendChild(presetBtns);
    container.appendChild(gfxRow);

    addToggle('Adaptive Dynamic Resolution (iPad FPS Protection)', this.graphics.dynamicResolution, (v) => {
      this.graphics.dynamicResolution = v;
      saveGraphicsConfig(this.graphics);
      this.callbacks.onGraphicsChanged(this.graphics);
    });

    addSlider(
      'Master Audio Volume',
      0,
      1.0,
      0.05,
      this.settings.audioVolume,
      (v) => `${Math.round(v * 100)}%`,
      (v) => (this.settings.audioVolume = v)
    );

    addSlider(
      'Touch Aim Sensitivity',
      0.0015,
      0.012,
      0.0005,
      this.settings.touchSensitivity,
      (v) => v.toFixed(4),
      (v) => (this.settings.touchSensitivity = v)
    );

    addSlider(
      'Mouse Aim Sensitivity',
      0.0008,
      0.008,
      0.0002,
      this.settings.mouseSensitivity,
      (v) => v.toFixed(4),
      (v) => (this.settings.mouseSensitivity = v)
    );

    addSlider(
      'ADS Sensitivity Multiplier',
      0.2,
      1.0,
      0.05,
      this.settings.adsSensitivityMultiplier,
      (v) => `${Math.round(v * 100)}%`,
      (v) => (this.settings.adsSensitivityMultiplier = v)
    );

    addSlider(
      'Field of View (FOV)',
      60,
      105,
      1,
      this.settings.fov,
      (v) => `${v}°`,
      (v) => (this.settings.fov = v)
    );

    addSlider(
      'Joystick Size',
      90,
      180,
      4,
      this.settings.joystickSize,
      (v) => `${v}px`,
      (v) => (this.settings.joystickSize = v)
    );

    addSlider(
      'Action Button Size',
      48,
      96,
      2,
      this.settings.buttonSize,
      (v) => `${v}px`,
      (v) => (this.settings.buttonSize = v)
    );

    addToggle('Gyroscope Aiming (Supported Devices)', this.settings.gyroEnabled, (v) => {
      this.settings.gyroEnabled = v;
    });

    addToggle('Show Touch Controls (Test Mode)', this.settings.forceShowTouchControls, (v) => {
      this.settings.forceShowTouchControls = v;
    });

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '10px';
    actions.style.marginTop = '4px';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.textContent = 'Customize Touch Layout';
    Object.assign(editBtn.style, {
      flex: '1',
      padding: '12px',
      borderRadius: '10px',
      border: 'none',
      background: '#2563eb',
      color: '#fff',
      fontWeight: '700',
      cursor: 'pointer',
    });
    editBtn.addEventListener('click', () => {
      this.close();
      this.callbacks.onEnterLayoutEdit();
    });

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.textContent = 'Reset Defaults';
    Object.assign(resetBtn.style, {
      padding: '12px 14px',
      borderRadius: '10px',
      border: '1px solid #475569',
      background: '#1e293b',
      color: '#e2e8f0',
      fontWeight: '600',
      cursor: 'pointer',
    });
    resetBtn.addEventListener('click', () => {
      const defaults = getDefaultControlSettings();
      Object.assign(this.settings, defaults);
      saveControlSettings(this.settings);
      this.renderBody(container);
      this.callbacks.onSettingsChanged(this.settings);
    });

    actions.append(editBtn, resetBtn);
    container.appendChild(actions);
  }
}
