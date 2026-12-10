import type { FlightState } from './service';
export type { FlightState } from './service';

export interface PluginContext {
  service: any;
}

export interface G1000Plugin {
  id: string;
  name: string;
  version: string;
  initialize(context: PluginContext): Promise<void>;
  destroy(): Promise<void>;
  onFlightStateUpdate?(state: FlightState): void;
  onDisplayRender?(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): void;
  onMenuRegister?(menuManager: MenuManager): void;
}

export interface MenuManager {
  registerMenuItem(id: string, label: string, action: () => void): void;
}
