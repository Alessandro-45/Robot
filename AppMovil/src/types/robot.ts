export type RobotRunState =
  | 'IDLE'
  | 'JOG'
  | 'GOTO'
  | 'HOMING'
  | 'ERASE'
  | 'PAUSED'
  | 'ALARM';

export interface RobotTelemetry {
  state: RobotRunState;
  x: number; // mm
  y: number; // mm
  solenoidDown: boolean;
  motorsEnabled: boolean;
  homed: boolean;
  drivers: {
    x: boolean;
    y: boolean;
  };
  limits: {
    xMin: boolean;
    xMax: boolean;
    yMin: boolean;
    yMax: boolean;
  };
  progress: number; // 0-100
  board: {
    w: number; // mm
    h: number; // mm
    step: number; // mm
  };
  wifi: {
    staConnected: boolean;
    staIp: string;
    apIp: string;
    staSsid: string;
  };
  msg: string;
}

export interface RobotConfig {
  staSsid: string;
  hasStaPass?: boolean;
  staPass?: string;
  apSsid?: string;
  widthMm: number;
  heightMm: number;
  stepsPerMm: number;
  maxSpeedMmS: number;
  accelMmS2: number;
  currentMa: number;
  eraseStepMm: number;
  invertX: boolean;
  invertY: boolean;
  softLimits: boolean;
}

export interface EraseZone {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface ScannedPage {
  id: string;
  uri: string;
  createdAt: string;
  filterMode: 'clean' | 'bw' | 'original';
  width: number;
  height: number;
}

export interface ClassSession {
  id: string;
  subject: string;
  topic: string;
  createdAt: string;
  pages: ScannedPage[];
  lastPdfUri?: string;
}

export type AppTab = 'control' | 'map' | 'scanner' | 'settings';
