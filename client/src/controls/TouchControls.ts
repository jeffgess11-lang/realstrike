import type { InputState } from '../gameplay/PlayerController.ts';
import {
  type ControlSettings,
  type TouchButtonId,
  saveControlSettings,
} from './TouchSettings.ts';

export interface TouchControlCallbacks {
  onLookDelta: (dx: number, dy: number) => void;
  onJump: () => void;
  onReload: () => void;
  onSwitchWeapon: () => void;
  onFireChange: (firing: boolean) => void;
  onAdsChange: (aiming: boolean) => void;
}

interface ButtonMeta {
  id: TouchButtonId;
  label: string;
  accent?: string;
}

const BUTTON_DEFS: ButtonMeta[] = [
  { id: 'fire', label: 'FIRE', accent: '#ef4444' },
  { id: 'ads', label: 'ADS', accent: '#3b82f6' },
  { id: 'jump', label: 'JUMP' },
  { id: 'crouch', label: 'SLIDE' },
  { id: 'reload', label: 'RLD' },
  { id: 'switch', label: 'SWAP' },
];

export class TouchControls {
  private readonly root: HTMLDivElement;
  private readonly aimZone: HTMLDivElement;
  private readonly joystickBase: HTMLDivElement;
  private readonly joystickKnob: HTMLDivElement;
  private readonly buttons = new Map<TouchButtonId, HTMLButtonElement>();
  private readonly editBanner: HTMLDivElement;

  private joystickTouchId: number | null = null;
  private joystickCenter = { x: 0, y: 0 };
  private joystickVector = { x: 0, y: 0 };

  private aimTouchId: number | null = null;
  private lastAimPos = { x: 0, y: 0 };

  private buttonTouchIds = new Map<number, TouchButtonId>();
  private crouchToggle = false;
  private adsToggle = false;
  private firing = false;

  private isEditingLayout = false;
  private draggingTarget: { type: 'joystick' } | { type: 'button'; id: TouchButtonId } | null =
    null;

  private gyroActive = false;
  private lastGyro: { alpha: number; beta: number; gamma: number } | null = null;

  public visible = false;

  constructor(
    private settings: ControlSettings,
    private readonly callbacks: TouchControlCallbacks
  ) {
    this.root = document.createElement('div');
    this.root.id = 'touch-controls-layer';
    Object.assign(this.root.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '15',
      pointerEvents: 'none',
      touchAction: 'none',
      display: 'none',
    });

    // Right-side swipe aiming area (covers right 60% of screen behind buttons)
    this.aimZone = document.createElement('div');
    Object.assign(this.aimZone.style, {
      position: 'absolute',
      top: '0',
      right: '0',
      width: '62%',
      height: '100%',
      pointerEvents: 'auto',
      touchAction: 'none',
    });
    this.root.appendChild(this.aimZone);

    // Left-side virtual joystick
    this.joystickBase = document.createElement('div');
    Object.assign(this.joystickBase.style, {
      position: 'absolute',
      borderRadius: '50%',
      background: 'rgba(15, 23, 42, 0.45)',
      border: '2px solid rgba(255, 255, 255, 0.28)',
      transform: 'translate(-50%, -50%)',
      pointerEvents: 'auto',
      touchAction: 'none',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    });

    this.joystickKnob = document.createElement('div');
    Object.assign(this.joystickKnob.style, {
      width: '44%',
      height: '44%',
      borderRadius: '50%',
      background: 'rgba(248, 250, 252, 0.78)',
      boxShadow: '0 2px 8px rgba(0, 0, 0, 0.45)',
      pointerEvents: 'none',
      transition: 'transform 0.04s linear',
    });
    this.joystickBase.appendChild(this.joystickKnob);
    this.root.appendChild(this.joystickBase);

    // Action buttons
    for (const def of BUTTON_DEFS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = def.label;
      Object.assign(btn.style, {
        position: 'absolute',
        borderRadius: '50%',
        transform: 'translate(-50%, -50%)',
        border: `2px solid ${def.accent ?? 'rgba(255,255,255,0.35)'}`,
        background: def.accent
          ? `${def.accent}44`
          : 'rgba(15, 23, 42, 0.58)',
        color: '#f8fafc',
        fontWeight: '700',
        fontSize: '12px',
        letterSpacing: '0.04em',
        pointerEvents: 'auto',
        touchAction: 'none',
        backdropFilter: 'blur(4px)',
      });
      this.buttons.set(def.id, btn);
      this.root.appendChild(btn);
    }

    // Layout edit mode banner
    this.editBanner = document.createElement('div');
    Object.assign(this.editBanner.style, {
      position: 'absolute',
      top: '14px',
      left: '50%',
      transform: 'translateX(-50%)',
      background: 'rgba(37, 99, 235, 0.92)',
      color: '#fff',
      padding: '8px 16px',
      borderRadius: '999px',
      fontSize: '13px',
      fontWeight: '600',
      display: 'none',
      pointerEvents: 'auto',
      zIndex: '20',
      boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
    });
    this.editBanner.textContent = 'Drag joystick or buttons to reposition • Tap here when done';
    this.editBanner.addEventListener('click', () => this.setEditMode(false));
    this.root.appendChild(this.editBanner);

    document.body.appendChild(this.root);

    this.applySettings(this.settings);
    this.bindEvents();
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.style.display = visible ? 'block' : 'none';
    if (!visible) {
      this.resetAllTouches();
    }
  }

  public setEditMode(editing: boolean): void {
    this.isEditingLayout = editing;
    this.editBanner.style.display = editing ? 'block' : 'none';
    this.aimZone.style.pointerEvents = editing ? 'none' : 'auto';
    if (editing) {
      this.setVisible(true);
      this.resetAllTouches();
    }
  }

  public applySettings(settings: ControlSettings): void {
    this.settings = settings;

    const jSize = settings.joystickSize;
    this.joystickBase.style.width = `${jSize}px`;
    this.joystickBase.style.height = `${jSize}px`;
    this.joystickBase.style.left = `${settings.joystickPosition.xPct}%`;
    this.joystickBase.style.top = `${settings.joystickPosition.yPct}%`;

    const bSize = settings.buttonSize;
    for (const [id, btn] of this.buttons) {
      const pos = settings.buttonPositions[id];
      const scale = id === 'fire' ? 1.18 : id === 'ads' ? 1.04 : 0.92;
      const px = Math.round(bSize * scale);
      btn.style.width = `${px}px`;
      btn.style.height = `${px}px`;
      btn.style.left = `${pos.xPct}%`;
      btn.style.top = `${pos.yPct}%`;
    }

    if (settings.gyroEnabled && !this.gyroActive) {
      void this.enableGyro();
    } else if (!settings.gyroEnabled) {
      this.gyroActive = false;
      this.lastGyro = null;
    }
  }

  public async enableGyro(): Promise<boolean> {
    const devOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (devOrient && typeof devOrient.requestPermission === 'function') {
      try {
        const result = await devOrient.requestPermission();
        if (result !== 'granted') return false;
      } catch {
        return false;
      }
    }
    this.gyroActive = true;
    this.lastGyro = null;
    return true;
  }

  public applyToInput(input: InputState): void {
    if (!this.visible || this.isEditingLayout) return;

    const deadzone = 0.16;
    const vx = this.joystickVector.x;
    const vy = this.joystickVector.y;
    const mag = Math.hypot(vx, vy);

    if (mag > deadzone) {
      input.forward = vy < -deadzone;
      input.backward = vy > deadzone;
      input.left = vx < -deadzone;
      input.right = vx > deadzone;
      // Push outer rim forward to auto-sprint on touchscreens
      input.sprint = vy < -0.78 && mag > 0.82;
    } else {
      input.forward = false;
      input.backward = false;
      input.left = false;
      input.right = false;
      input.sprint = false;
    }

    input.crouch = this.crouchToggle;
  }

  private resetAllTouches(): void {
    this.joystickTouchId = null;
    this.joystickVector = { x: 0, y: 0 };
    this.joystickKnob.style.transform = 'translate(0px, 0px)';
    this.aimTouchId = null;
    this.buttonTouchIds.clear();
    if (this.firing) {
      this.firing = false;
      this.callbacks.onFireChange(false);
    }
  }

  private bindEvents(): void {
    // Gyroscope aiming
    window.addEventListener('deviceorientation', (e) => {
      if (!this.gyroActive || !this.settings.gyroEnabled || !this.visible || this.isEditingLayout) {
        return;
      }
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      if (!this.lastGyro) {
        this.lastGyro = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
        return;
      }
      let dAlpha = e.alpha - this.lastGyro.alpha;
      if (dAlpha > 180) dAlpha -= 360;
      if (dAlpha < -180) dAlpha += 360;
      const dGamma = e.gamma - this.lastGyro.gamma;

      this.lastGyro = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
      const scale = 3.2 * this.settings.gyroSensitivity;
      this.callbacks.onLookDelta(-dAlpha * scale, dGamma * scale);
    });

    // Joystick touch handling
    this.joystickBase.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        const touch = e.changedTouches[0];
        if (!touch) return;
        if (this.isEditingLayout) {
          this.draggingTarget = { type: 'joystick' };
          return;
        }
        if (this.joystickTouchId !== null) return;
        this.joystickTouchId = touch.identifier;
        const rect = this.joystickBase.getBoundingClientRect();
        this.joystickCenter = {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        };
        this.updateJoystick(touch.clientX, touch.clientY);
      },
      { passive: false }
    );

    // Aim zone touch handling
    this.aimZone.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        if (this.isEditingLayout) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (this.aimTouchId === null && t.identifier !== this.joystickTouchId) {
            this.aimTouchId = t.identifier;
            this.lastAimPos = { x: t.clientX, y: t.clientY };
            break;
          }
        }
      },
      { passive: false }
    );

    // Buttons touch handling
    for (const [id, btn] of this.buttons) {
      btn.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          const touch = e.changedTouches[0];
          if (!touch) return;
          if (this.isEditingLayout) {
            this.draggingTarget = { type: 'button', id };
            return;
          }
          this.buttonTouchIds.set(touch.identifier, id);
          this.handleButtonPress(id, true);
        },
        { passive: false }
      );

      // Mouse support for dragging in Desktop Layout Edit / Test Mode
      btn.addEventListener('mousedown', (e) => {
        if (!this.isEditingLayout) return;
        e.preventDefault();
        this.draggingTarget = { type: 'button', id };
      });
    }

    this.joystickBase.addEventListener('mousedown', (e) => {
      if (!this.isEditingLayout) return;
      e.preventDefault();
      this.draggingTarget = { type: 'joystick' };
    });

    window.addEventListener('mousemove', (e) => {
      if (this.isEditingLayout && this.draggingTarget) {
        this.dragControlTo(e.clientX, e.clientY);
      }
    });

    window.addEventListener('mouseup', () => {
      if (this.draggingTarget) {
        this.draggingTarget = null;
        saveControlSettings(this.settings);
      }
    });

    window.addEventListener(
      'touchmove',
      (e) => {
        if (!this.visible) return;
        if (this.isEditingLayout && this.draggingTarget) {
          e.preventDefault();
          const touch = e.changedTouches[0];
          if (touch) this.dragControlTo(touch.clientX, touch.clientY);
          return;
        }

        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.joystickTouchId) {
            e.preventDefault();
            this.updateJoystick(t.clientX, t.clientY);
          } else if (t.identifier === this.aimTouchId) {
            e.preventDefault();
            const dx = t.clientX - this.lastAimPos.x;
            const dy = t.clientY - this.lastAimPos.y;
            this.lastAimPos = { x: t.clientX, y: t.clientY };
            this.callbacks.onLookDelta(dx, dy);
          }
        }
      },
      { passive: false }
    );

    const endTouch = (e: TouchEvent): void => {
      if (this.isEditingLayout && this.draggingTarget) {
        this.draggingTarget = null;
        saveControlSettings(this.settings);
        return;
      }

      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.joystickTouchId) {
          this.joystickTouchId = null;
          this.joystickVector = { x: 0, y: 0 };
          this.joystickKnob.style.transform = 'translate(0px, 0px)';
        } else if (t.identifier === this.aimTouchId) {
          this.aimTouchId = null;
        } else if (this.buttonTouchIds.has(t.identifier)) {
          const id = this.buttonTouchIds.get(t.identifier)!;
          this.buttonTouchIds.delete(t.identifier);
          this.handleButtonPress(id, false);
        }
      }
    };

    window.addEventListener('touchend', endTouch, { passive: false });
    window.addEventListener('touchcancel', endTouch, { passive: false });
  }

  private dragControlTo(clientX: number, clientY: number): void {
    const xPct = Math.max(6, Math.min(94, (clientX / window.innerWidth) * 100));
    const yPct = Math.max(10, Math.min(90, (clientY / window.innerHeight) * 100));
    if (!this.draggingTarget) return;

    if (this.draggingTarget.type === 'joystick') {
      this.settings.joystickPosition = { xPct, yPct };
      this.joystickBase.style.left = `${xPct}%`;
      this.joystickBase.style.top = `${yPct}%`;
    } else {
      const id = this.draggingTarget.id;
      this.settings.buttonPositions[id] = { xPct, yPct };
      const btn = this.buttons.get(id);
      if (btn) {
        btn.style.left = `${xPct}%`;
        btn.style.top = `${yPct}%`;
      }
    }
  }

  private updateJoystick(clientX: number, clientY: number): void {
    const maxRadius = this.settings.joystickSize * 0.38;
    const dx = clientX - this.joystickCenter.x;
    const dy = clientY - this.joystickCenter.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);

    const knobX = Math.cos(angle) * clamped;
    const knobY = Math.sin(angle) * clamped;
    this.joystickKnob.style.transform = `translate(${knobX}px, ${knobY}px)`;

    this.joystickVector = {
      x: maxRadius > 0 ? knobX / maxRadius : 0,
      y: maxRadius > 0 ? knobY / maxRadius : 0,
    };
  }

  private handleButtonPress(id: TouchButtonId, pressed: boolean): void {
    const btn = this.buttons.get(id);
    if (btn) {
      btn.style.opacity = pressed ? '1' : '0.85';
      btn.style.transform = pressed
        ? 'translate(-50%, -50%) scale(0.93)'
        : 'translate(-50%, -50%) scale(1)';
    }

    switch (id) {
      case 'fire':
        this.firing = pressed;
        this.callbacks.onFireChange(pressed);
        break;
      case 'ads':
        if (pressed) {
          this.adsToggle = !this.adsToggle;
          this.callbacks.onAdsChange(this.adsToggle);
          if (btn) {
            btn.style.background = this.adsToggle ? '#3b82f6aa' : '#3b82f644';
          }
        }
        break;
      case 'jump':
        if (pressed) this.callbacks.onJump();
        break;
      case 'crouch':
        if (pressed) {
          this.crouchToggle = !this.crouchToggle;
          if (btn) {
            btn.style.background = this.crouchToggle
              ? 'rgba(250, 204, 21, 0.45)'
              : 'rgba(15, 23, 42, 0.58)';
          }
        }
        break;
      case 'reload':
        if (pressed) this.callbacks.onReload();
        break;
      case 'switch':
        if (pressed) this.callbacks.onSwitchWeapon();
        break;
    }
  }
}
