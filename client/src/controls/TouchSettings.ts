export interface ControlPosition {
  xPct: number; // 0-100 viewport width %
  yPct: number; // 0-100 viewport height %
}

export type TouchButtonId = 'fire' | 'ads' | 'jump' | 'crouch' | 'reload' | 'switch';

export interface ControlSettings {
  mouseSensitivity: number;
  touchSensitivity: number;
  adsSensitivityMultiplier: number;
  fov: number;
  joystickSize: number; // px diameter (90 - 180)
  buttonSize: number; // px diameter (48 - 96)
  gyroEnabled: boolean;
  gyroSensitivity: number;
  audioVolume: number; // 0 - 1
  forceShowTouchControls: boolean;
  joystickPosition: ControlPosition;
  buttonPositions: Record<TouchButtonId, ControlPosition>;
}

const STORAGE_KEY = 'realstrike_control_settings_v1';

export function getDefaultControlSettings(): ControlSettings {
  return {
    mouseSensitivity: 0.0022,
    touchSensitivity: 0.0045,
    adsSensitivityMultiplier: 0.55,
    fov: 75,
    joystickSize: 130,
    buttonSize: 66,
    gyroEnabled: false,
    gyroSensitivity: 1.0,
    audioVolume: 0.35,
    forceShowTouchControls: false,
    joystickPosition: { xPct: 14, yPct: 74 },
    buttonPositions: {
      fire: { xPct: 86, yPct: 72 },
      ads: { xPct: 75, yPct: 78 },
      jump: { xPct: 90, yPct: 52 },
      crouch: { xPct: 79, yPct: 58 },
      reload: { xPct: 68, yPct: 64 },
      switch: { xPct: 89, yPct: 34 },
    },
  };
}

export function loadControlSettings(): ControlSettings {
  const defaults = getDefaultControlSettings();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ControlSettings>;
    return {
      ...defaults,
      ...parsed,
      joystickPosition: {
        ...defaults.joystickPosition,
        ...(parsed.joystickPosition ?? {}),
      },
      buttonPositions: {
        ...defaults.buttonPositions,
        ...(parsed.buttonPositions ?? {}),
      },
    };
  } catch {
    return defaults;
  }
}

export function saveControlSettings(settings: ControlSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function isTouchDevice(): boolean {
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}
