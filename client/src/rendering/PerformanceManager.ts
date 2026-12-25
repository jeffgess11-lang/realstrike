import * as THREE from 'three';
import type { GraphicsPreset } from '@realstrike/shared';

export interface GraphicsConfig {
  preset: GraphicsPreset;
  dynamicResolution: boolean;
  showPerfTelemetry: boolean;
}

export interface PresetProfile {
  maxPixelRatio: number;
  minPixelRatio: number;
  targetFps: number;
  shadowsEnabled: boolean;
  fogFar: number;
  cameraFar: number;
  shellEjection: boolean;
  useHighGlb: boolean;
}

export const GRAPHICS_PROFILES: Record<GraphicsPreset, PresetProfile> = {
  LOW: {
    maxPixelRatio: 1.0,
    minPixelRatio: 0.65,
    targetFps: 30,
    shadowsEnabled: false,
    fogFar: 200,
    cameraFar: 260,
    shellEjection: false,
    useHighGlb: false,
  },
  MEDIUM: {
    maxPixelRatio: 1.35,
    minPixelRatio: 0.85,
    targetFps: 45,
    shadowsEnabled: false,
    fogFar: 300,
    cameraFar: 380,
    shellEjection: true,
    useHighGlb: false,
  },
  HIGH: {
    maxPixelRatio: 2.0,
    minPixelRatio: 1.0,
    targetFps: 55,
    shadowsEnabled: true,
    fogFar: 420,
    cameraFar: 520,
    shellEjection: true,
    useHighGlb: true,
  },
};

const GFX_STORAGE_KEY = 'realstrike_graphics_v1';

export function detectRecommendedPreset(): GraphicsPreset {
  const ua = navigator.userAgent || '';
  const isIpad =
    /iPad/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isMobile = /iPhone|Android|Mobile/i.test(ua) || navigator.maxTouchPoints > 1;
  const memGb = (navigator as unknown as { deviceMemory?: number }).deviceMemory;

  if (isIpad) {
    // Conservative default for iPad 9th Gen (A13 / 3 GB RAM)
    return typeof memGb === 'number' && memGb >= 4 ? 'MEDIUM' : 'LOW';
  }
  if (isMobile) return 'LOW';
  if (typeof memGb === 'number' && memGb <= 4) return 'MEDIUM';
  return 'HIGH';
}

export function loadGraphicsConfig(): GraphicsConfig {
  const recommended = detectRecommendedPreset();
  const defaults: GraphicsConfig = {
    preset: recommended,
    dynamicResolution: true,
    showPerfTelemetry: true,
  };
  try {
    const raw = localStorage.getItem(GFX_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GraphicsConfig>;
    return {
      preset:
        parsed.preset === 'LOW' || parsed.preset === 'MEDIUM' || parsed.preset === 'HIGH'
          ? parsed.preset
          : defaults.preset,
      dynamicResolution: parsed.dynamicResolution ?? defaults.dynamicResolution,
      showPerfTelemetry: parsed.showPerfTelemetry ?? defaults.showPerfTelemetry,
    };
  } catch {
    return defaults;
  }
}

export function saveGraphicsConfig(cfg: GraphicsConfig): void {
  try {
    localStorage.setItem(GFX_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export class PerformanceManager {
  public currentScale = 1.0;
  public lastFps = 60;
  private sampleFrames = 0;
  private sampleStartMs = performance.now();

  constructor(
    public config: GraphicsConfig,
    private readonly renderer: THREE.WebGLRenderer,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly dirLight: THREE.DirectionalLight
  ) {
    this.applyPreset();
  }

  public getProfile(): PresetProfile {
    return GRAPHICS_PROFILES[this.config.preset];
  }

  public applyPreset(): void {
    const profile = this.getProfile();
    const dpr = window.devicePixelRatio || 1;
    this.currentScale = Math.min(dpr, profile.maxPixelRatio);
    this.renderer.setPixelRatio(this.currentScale);
    this.renderer.shadowMap.enabled = profile.shadowsEnabled;
    if (profile.shadowsEnabled) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.dirLight.castShadow = true;
      this.dirLight.shadow.mapSize.set(1024, 1024);
    } else {
      this.dirLight.castShadow = false;
    }

    this.camera.far = profile.cameraFar;
    this.camera.updateProjectionMatrix();
    saveGraphicsConfig(this.config);
  }

  public recordFrame(nowMs: number): boolean {
    this.sampleFrames++;
    const elapsed = nowMs - this.sampleStartMs;
    if (elapsed < 1000) return false;

    this.lastFps = Math.round((this.sampleFrames * 1000) / elapsed);
    this.sampleFrames = 0;
    this.sampleStartMs = nowMs;

    if (this.config.dynamicResolution) {
      const profile = this.getProfile();
      const maxDpr = Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio);
      if (this.lastFps < profile.targetFps - 3 && this.currentScale > profile.minPixelRatio) {
        this.currentScale = Math.max(profile.minPixelRatio, Number((this.currentScale - 0.1).toFixed(2)));
        this.renderer.setPixelRatio(this.currentScale);
      } else if (this.lastFps > profile.targetFps + 8 && this.currentScale < maxDpr) {
        this.currentScale = Math.min(maxDpr, Number((this.currentScale + 0.05).toFixed(2)));
        this.renderer.setPixelRatio(this.currentScale);
      }
    }

    return true;
  }

  public getTelemetrySummary(): string {
    const info = this.renderer.info;
    const scalePct = Math.round(this.currentScale * 100);
    return `FPS: ${this.lastFps} | ${this.config.preset} (${scalePct}%) | Calls: ${info.render.calls} | Tris: ${info.render.triangles}`;
  }
}
