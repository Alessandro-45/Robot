import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  EraseZone,
  RobotConfig,
  RobotTelemetry,
} from '../types/robot';

const STORAGE_KEYS = {
  HOST: '@robot_host_v1',
  SIMULATOR: '@robot_simulator_v1',
  ASK_SCAN: '@robot_ask_scan_v1',
};

const DEFAULT_CONFIG: RobotConfig = {
  staSsid: '',
  hasStaPass: false,
  apSsid: 'RobotPizarra-AP',
  widthMm: 1700,
  heightMm: 700,
  stepsPerMm: 160,
  maxSpeedMmS: 50,
  accelMmS2: 150,
  currentMa: 400,
  eraseStepMm: 35,
  invertX: false,
  invertY: false,
  softLimits: true,
};

const makeInitialTelemetry = (cfg: RobotConfig): RobotTelemetry => ({
  state: 'IDLE',
  x: 0,
  y: 0,
  solenoidDown: false,
  motorsEnabled: false,
  homed: false,
  drivers: { x: true, y: true },
  limits: { xMin: true, xMax: false, yMin: true, yMax: false },
  progress: 0,
  board: { w: cfg.widthMm, h: cfg.heightMm, step: cfg.eraseStepMm },
  wifi: {
    staConnected: false,
    staIp: '',
    apIp: '192.168.4.1',
    staSsid: cfg.staSsid,
  },
  msg: 'Listo',
});

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'simulator';

interface SimInternalState {
  telemetry: RobotTelemetry;
  config: RobotConfig;
  jogVx: number;
  jogVy: number;
  lastJogMs: number;
  gotoTarget: { x: number; y: number } | null;
  homeTimer: number;
  eraseJob: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    step: number;
    curY: number;
    goRight: boolean;
    phase: 'MOVE_START' | 'SWEEP' | 'RETURN';
    aligningToEdge: boolean;
    totalPasses: number;
    donePasses: number;
  } | null;
  pausedJob: boolean;
}

interface RobotContextValue {
  host: string;
  setHost: (newHost: string) => void;
  connectionStatus: ConnectionStatus;
  simulatorMode: boolean;
  setSimulatorMode: (enabled: boolean) => void;
  askScanBeforeErase: boolean;
  setAskScanBeforeErase: (ask: boolean) => void;
  telemetry: RobotTelemetry;
  config: RobotConfig;
  lastError: string | null;
  pendingEraseZone: EraseZone | null;
  setPendingEraseZone: (zone: EraseZone | null) => void;
  connectToRobot: (overrideHost?: string) => void;
  disconnectRobot: () => void;
  sendJog: (vx: number, vy: number, forceImmediate?: boolean) => void;
  sendGoto: (x: number, y: number) => void;
  sendHome: () => void;
  sendSetZero: () => void;
  sendErase: (zone?: EraseZone, stepMm?: number) => void;
  sendPause: () => void;
  sendResume: () => void;
  sendStop: () => void;
  sendSolenoid: (down: boolean) => void;
  sendMotors: (on: boolean) => void;
  sendCheckDrivers: () => void;
  fetchConfig: () => Promise<RobotConfig | null>;
  saveConfig: (partial: Partial<RobotConfig> & { reconnectWifi?: boolean }) => Promise<boolean>;
}

const RobotContext = createContext<RobotContextValue | null>(null);

export const RobotProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [host, setHostState] = useState<string>('192.168.4.1');
  const [simulatorMode, setSimulatorModeState] = useState<boolean>(true);
  const [askScanBeforeErase, setAskScanState] = useState<boolean>(true);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('simulator');
  const [config, setConfig] = useState<RobotConfig>(DEFAULT_CONFIG);
  const [telemetry, setTelemetry] = useState<RobotTelemetry>(() =>
    makeInitialTelemetry(DEFAULT_CONFIG),
  );
  const [lastError, setLastError] = useState<string | null>(null);
  const [pendingEraseZone, setPendingEraseZone] = useState<EraseZone | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastJogSentAtRef = useRef<number>(0);
  const hostRef = useRef<string>(host);
  const simModeRef = useRef<boolean>(simulatorMode);

  const simRef = useRef<SimInternalState>({
    telemetry: {
      ...makeInitialTelemetry(DEFAULT_CONFIG),
      homed: true,
      msg: 'Simulador activo (sin hardware)',
    },
    config: { ...DEFAULT_CONFIG },
    jogVx: 0,
    jogVy: 0,
    lastJogMs: 0,
    gotoTarget: null,
    homeTimer: 0,
    eraseJob: null,
    pausedJob: false,
  });

  useEffect(() => {
    hostRef.current = host;
  }, [host]);

  useEffect(() => {
    simModeRef.current = simulatorMode;
  }, [simulatorMode]);

  // Cargar preferencias guardadas al arrancar
  useEffect(() => {
    (async () => {
      try {
        const [savedHost, savedSim, savedAsk] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.HOST),
          AsyncStorage.getItem(STORAGE_KEYS.SIMULATOR),
          AsyncStorage.getItem(STORAGE_KEYS.ASK_SCAN),
        ]);
        if (savedHost) {
          setHostState(savedHost);
          hostRef.current = savedHost;
        }
        if (savedAsk !== null) {
          setAskScanState(savedAsk === 'true');
        }
        if (savedSim !== null) {
          const useSim = savedSim === 'true';
          setSimulatorModeState(useSim);
          simModeRef.current = useSim;
          setConnectionStatus(useSim ? 'simulator' : 'disconnected');
        }
      } catch {
        // Ignorar fallo de lectura inicial
      }
    })();
  }, []);

  const setHost = useCallback((newHost: string) => {
    const clean = newHost.trim();
    setHostState(clean);
    hostRef.current = clean;
    AsyncStorage.setItem(STORAGE_KEYS.HOST, clean).catch(() => {});
  }, []);

  const setAskScanBeforeErase = useCallback((ask: boolean) => {
    setAskScanState(ask);
    AsyncStorage.setItem(STORAGE_KEYS.ASK_SCAN, ask ? 'true' : 'false').catch(() => {});
  }, []);

  const closeSocket = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch {
        // Ignorar
      }
      wsRef.current = null;
    }
  }, []);

  const fetchWithTimeout = useCallback(
    async (url: string, options?: RequestInit, timeoutMs = 3500): Promise<Response> => {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetch(url, { ...options, signal: controller.signal });
      } finally {
        clearTimeout(id);
      }
    },
    [],
  );

  const fetchConfig = useCallback(async (): Promise<RobotConfig | null> => {
    if (simModeRef.current) {
      setConfig(simRef.current.config);
      return simRef.current.config;
    }
    try {
      const res = await fetchWithTimeout(`http://${hostRef.current}/api/config`);
      if (!res.ok) return null;
      const data = (await res.json()) as RobotConfig;
      setConfig(data);
      return data;
    } catch {
      return null;
    }
  }, [fetchWithTimeout]);

  const openSocket = useCallback(
    (targetHost?: string) => {
      const h = (targetHost ?? hostRef.current).trim();
      if (!h || simModeRef.current) return;

      closeSocket();
      setLastError(null);
      setConnectionStatus('connecting');

      try {
        const ws = new WebSocket(`ws://${h}:81`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (simModeRef.current) {
            ws.close();
            return;
          }
          setConnectionStatus('connected');
          setLastError(null);
          fetchConfig().catch(() => {});
        };

        ws.onmessage = (ev) => {
          try {
            const parsed = JSON.parse(String(ev.data)) as RobotTelemetry;
            setTelemetry(parsed);
          } catch {
            // Ignorar trama malformada
          }
        };

        ws.onerror = () => {
          setLastError(`No se pudo conectar con ws://${h}:81`);
        };

        ws.onclose = () => {
          wsRef.current = null;
          if (!simModeRef.current) {
            setConnectionStatus('disconnected');
            reconnectTimerRef.current = setTimeout(() => {
              if (!simModeRef.current) {
                openSocket();
              }
            }, 3500);
          }
        };
      } catch (err) {
        setConnectionStatus('disconnected');
        setLastError(err instanceof Error ? err.message : 'Error abriendo WebSocket');
      }
    },
    [closeSocket, fetchConfig],
  );

  const setSimulatorMode = useCallback(
    (enabled: boolean) => {
      setSimulatorModeState(enabled);
      simModeRef.current = enabled;
      AsyncStorage.setItem(STORAGE_KEYS.SIMULATOR, enabled ? 'true' : 'false').catch(() => {});
      if (enabled) {
        closeSocket();
        setLastError(null);
        setConnectionStatus('simulator');
        setTelemetry({ ...simRef.current.telemetry });
      } else {
        setConnectionStatus('disconnected');
        openSocket();
      }
    },
    [closeSocket, openSocket],
  );

  const connectToRobot = useCallback(
    (overrideHost?: string) => {
      if (overrideHost !== undefined) {
        setHost(overrideHost);
      }
      if (simModeRef.current) {
        setSimulatorModeState(false);
        simModeRef.current = false;
        AsyncStorage.setItem(STORAGE_KEYS.SIMULATOR, 'false').catch(() => {});
      }
      openSocket(overrideHost ?? hostRef.current);
    },
    [openSocket, setHost],
  );

  const disconnectRobot = useCallback(() => {
    closeSocket();
    if (!simModeRef.current) {
      setConnectionStatus('disconnected');
    }
  }, [closeSocket]);

  // Conectar al inicio si el modo simulador esta desactivado
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!simModeRef.current) {
        openSocket();
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      closeSocket();
    };
  }, [closeSocket, openSocket]);

  // Bucle de simulacion fisica a 20 Hz
  useEffect(() => {
    if (!simulatorMode) return;
    setConnectionStatus('simulator');

    const interval = setInterval(() => {
      const sim = simRef.current;
      const t = sim.telemetry;
      const c = sim.config;
      const dt = 0.05; // 50 ms
      const now = Date.now();

      if (t.state === 'JOG') {
        if (now - sim.lastJogMs > 350) {
          sim.jogVx = 0;
          sim.jogVy = 0;
        }
        t.x = Math.max(0, Math.min(c.widthMm, t.x + sim.jogVx * dt));
        t.y = Math.max(0, Math.min(c.heightMm, t.y + sim.jogVy * dt));
        if (Math.abs(sim.jogVx) < 0.05 && Math.abs(sim.jogVy) < 0.05) {
          t.state = 'IDLE';
          t.msg = 'Simulador listo';
        }
      } else if (t.state === 'GOTO' && sim.gotoTarget) {
        const dx = sim.gotoTarget.x - t.x;
        const dy = sim.gotoTarget.y - t.y;
        const dist = Math.hypot(dx, dy);
        const step = c.maxSpeedMmS * dt;
        if (dist <= step) {
          t.x = sim.gotoTarget.x;
          t.y = sim.gotoTarget.y;
          sim.gotoTarget = null;
          t.state = 'IDLE';
          t.msg = 'Posicion alcanzada (Simulador)';
        } else {
          t.x += (dx / dist) * step;
          t.y += (dy / dist) * step;
        }
      } else if (t.state === 'HOMING') {
        const speed = 120 * dt;
        const dist = Math.hypot(t.x, t.y);
        if (dist <= speed) {
          t.x = 0;
          t.y = 0;
          t.homed = true;
          t.progress = 100;
          t.state = 'IDLE';
          t.msg = 'Homing completado en (0, 0)';
        } else {
          t.x -= (t.x / dist) * speed;
          t.y -= (t.y / dist) * speed;
          sim.homeTimer += 5;
          t.progress = Math.min(95, sim.homeTimer);
        }
      } else if (t.state === 'ERASE' && sim.eraseJob) {
        const job = sim.eraseJob;
        const moveStep = Math.max(c.maxSpeedMmS, 80) * dt * 2.5; // Simulacion agil en pantalla
        const moveTowards = (tx: number, ty: number): boolean => {
          const dx = tx - t.x;
          const dy = ty - t.y;
          const d = Math.hypot(dx, dy);
          if (d <= moveStep) {
            t.x = tx;
            t.y = ty;
            return true;
          }
          t.x += (dx / d) * moveStep;
          t.y += (dy / d) * moveStep;
          return false;
        };

        if (job.phase === 'MOVE_START') {
          t.solenoidDown = false;
          if (moveTowards(job.x1, job.y1)) {
            t.solenoidDown = true;
            job.phase = 'SWEEP';
            job.aligningToEdge = true;
          }
        } else if (job.phase === 'SWEEP') {
          t.solenoidDown = true;
          const targetX = job.aligningToEdge
            ? job.goRight
              ? job.x2
              : job.x1
            : t.x;
          const targetY = job.curY;
          if (moveTowards(targetX, targetY)) {
            if (job.aligningToEdge) {
              job.donePasses += 1;
              t.progress = Math.min(95, Math.round((job.donePasses / job.totalPasses) * 95));
              if (job.curY >= job.y2 - 0.5) {
                t.solenoidDown = false;
                job.phase = 'RETURN';
                t.msg = 'Regresando al origen...';
              } else {
                job.curY = Math.min(job.y2, job.curY + job.step);
                job.goRight = !job.goRight;
                job.aligningToEdge = false;
              }
            } else {
              job.aligningToEdge = true;
            }
          }
        } else if (job.phase === 'RETURN') {
          t.solenoidDown = false;
          if (moveTowards(0, 0)) {
            t.progress = 100;
            sim.eraseJob = null;
            t.state = 'IDLE';
            t.msg = 'Borrado completado (Simulador)';
          }
        }
      }

      t.limits = {
        xMin: t.x <= 0.5,
        xMax: t.x >= c.widthMm - 0.5,
        yMin: t.y <= 0.5,
        yMax: t.y >= c.heightMm - 0.5,
      };
      t.board = { w: c.widthMm, h: c.heightMm, step: c.eraseStepMm };

      setTelemetry({
        ...t,
        drivers: { ...t.drivers },
        limits: { ...t.limits },
        board: { ...t.board },
        wifi: { ...t.wifi },
      });
    }, 50);

    return () => clearInterval(interval);
  }, [simulatorMode]);

  const sendPayload = useCallback(
    (payload: Record<string, unknown>) => {
      if (simModeRef.current) {
        const sim = simRef.current;
        const t = sim.telemetry;
        const c = sim.config;
        const cmd = String(payload.cmd || '');

        if (cmd === 'stop') {
          t.solenoidDown = false;
          t.motorsEnabled = false;
          sim.jogVx = 0;
          sim.jogVy = 0;
          sim.gotoTarget = null;
          sim.eraseJob = null;
          t.progress = 0;
          t.state = 'IDLE';
          t.msg = 'Paro de emergencia (Simulador)';
        } else if (cmd === 'jog') {
          if (t.state !== 'IDLE' && t.state !== 'JOG') return;
          t.motorsEnabled = true;
          sim.jogVx = Number(payload.vx || 0);
          sim.jogVy = Number(payload.vy || 0);
          sim.lastJogMs = Date.now();
          if (Math.abs(sim.jogVx) > 0.05 || Math.abs(sim.jogVy) > 0.05) {
            t.state = 'JOG';
            t.msg = 'Control manual activo';
          }
        } else if (cmd === 'goto') {
          t.motorsEnabled = true;
          sim.gotoTarget = {
            x: Math.max(0, Math.min(c.widthMm, Number(payload.x || 0))),
            y: Math.max(0, Math.min(c.heightMm, Number(payload.y || 0))),
          };
          t.state = 'GOTO';
          t.msg = `Moviendo a (${Math.round(sim.gotoTarget.x)}, ${Math.round(sim.gotoTarget.y)}) mm`;
        } else if (cmd === 'home') {
          t.motorsEnabled = true;
          t.solenoidDown = false;
          sim.eraseJob = null;
          sim.gotoTarget = null;
          sim.homeTimer = 10;
          t.progress = 10;
          t.state = 'HOMING';
          t.msg = 'Buscando origen (Homing)...';
        } else if (cmd === 'set_zero') {
          t.x = 0;
          t.y = 0;
          t.homed = true;
          t.msg = 'Origen (0, 0) fijado manualmente';
        } else if (cmd === 'erase') {
          const x1 = Math.max(0, Math.min(c.widthMm, Math.min(Number(payload.x1 ?? 0), Number(payload.x2 ?? c.widthMm))));
          const x2 = Math.max(0, Math.min(c.widthMm, Math.max(Number(payload.x1 ?? 0), Number(payload.x2 ?? c.widthMm))));
          const y1 = Math.max(0, Math.min(c.heightMm, Math.min(Number(payload.y1 ?? 0), Number(payload.y2 ?? c.heightMm))));
          const y2 = Math.max(0, Math.min(c.heightMm, Math.max(Number(payload.y1 ?? 0), Number(payload.y2 ?? c.heightMm))));
          const step = Number(payload.step ?? c.eraseStepMm) || c.eraseStepMm;
          const spanY = y2 - y1;
          let passes = Math.floor(spanY / step) + 1;
          if (spanY % step > 1) passes += 1;
          t.motorsEnabled = true;
          t.solenoidDown = false;
          t.progress = 0;
          sim.eraseJob = {
            x1,
            y1,
            x2,
            y2,
            step,
            curY: y1,
            goRight: true,
            phase: 'MOVE_START',
            aligningToEdge: false,
            totalPasses: Math.max(1, passes),
            donePasses: 0,
          };
          t.state = 'ERASE';
          t.msg = 'Iniciando borrado en zigzag...';
        } else if (cmd === 'pause') {
          if (t.state === 'ERASE') {
            t.solenoidDown = false;
            t.state = 'PAUSED';
            t.msg = 'Borrado en pausa';
          }
        } else if (cmd === 'resume') {
          if (t.state === 'PAUSED' && sim.eraseJob) {
            t.state = 'ERASE';
            t.msg = 'Reanudando borrado...';
          }
        } else if (cmd === 'solenoid') {
          t.solenoidDown = Boolean(payload.down);
          t.msg = t.solenoidDown ? 'Solenoide abajo (borrando)' : 'Solenoide arriba (reposo)';
        } else if (cmd === 'motors') {
          t.motorsEnabled = Boolean(payload.on);
          t.msg = t.motorsEnabled ? 'Motores energizados' : 'Motores liberados';
        } else if (cmd === 'check_drivers') {
          t.drivers = { x: true, y: true };
          t.msg = 'Drivers TMC5160 OK (Simulador)';
        }
        return;
      }

      const body = JSON.stringify(payload);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(body);
      } else {
        fetchWithTimeout(`http://${hostRef.current}/api/cmd`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        }).catch(() => {});
      }
    },
    [fetchWithTimeout],
  );

  const sendJog = useCallback(
    (vx: number, vy: number, forceImmediate = false) => {
      const now = Date.now();
      if (!forceImmediate && now - lastJogSentAtRef.current < 80) {
        return;
      }
      lastJogSentAtRef.current = now;
      sendPayload({
        cmd: 'jog',
        vx: Number(vx.toFixed(1)),
        vy: Number(vy.toFixed(1)),
      });
    },
    [sendPayload],
  );

  const sendGoto = useCallback(
    (x: number, y: number) => sendPayload({ cmd: 'goto', x, y }),
    [sendPayload],
  );

  const sendHome = useCallback(() => sendPayload({ cmd: 'home' }), [sendPayload]);
  const sendSetZero = useCallback(() => sendPayload({ cmd: 'set_zero' }), [sendPayload]);

  const sendErase = useCallback(
    (zone?: EraseZone, stepMm?: number) => {
      const w = telemetry.board.w || config.widthMm;
      const h = telemetry.board.h || config.heightMm;
      const z = zone ?? { x1: 0, y1: 0, x2: w, y2: h };
      sendPayload({
        cmd: 'erase',
        x1: Math.round(z.x1),
        y1: Math.round(z.y1),
        x2: Math.round(z.x2),
        y2: Math.round(z.y2),
        step: stepMm ?? config.eraseStepMm,
      });
    },
    [config.eraseStepMm, config.heightMm, config.widthMm, sendPayload, telemetry.board.h, telemetry.board.w],
  );

  const sendPause = useCallback(() => sendPayload({ cmd: 'pause' }), [sendPayload]);
  const sendResume = useCallback(() => sendPayload({ cmd: 'resume' }), [sendPayload]);
  const sendStop = useCallback(() => sendPayload({ cmd: 'stop' }), [sendPayload]);
  const sendSolenoid = useCallback(
    (down: boolean) => sendPayload({ cmd: 'solenoid', down }),
    [sendPayload],
  );
  const sendMotors = useCallback(
    (on: boolean) => sendPayload({ cmd: 'motors', on }),
    [sendPayload],
  );
  const sendCheckDrivers = useCallback(
    () => sendPayload({ cmd: 'check_drivers' }),
    [sendPayload],
  );

  const saveConfig = useCallback(
    async (partial: Partial<RobotConfig> & { reconnectWifi?: boolean }): Promise<boolean> => {
      if (simModeRef.current) {
        const merged = { ...simRef.current.config, ...partial };
        simRef.current.config = merged;
        setConfig(merged);
        return true;
      }
      try {
        const res = await fetchWithTimeout(
          `http://${hostRef.current}/api/config`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(partial),
          },
          5000,
        );
        if (!res.ok) return false;
        const updated = (await res.json()) as RobotConfig;
        setConfig(updated);
        return true;
      } catch (err) {
        setLastError(err instanceof Error ? err.message : 'Error guardando configuracion');
        return false;
      }
    },
    [fetchWithTimeout],
  );

  return (
    <RobotContext.Provider
      value={{
        host,
        setHost,
        connectionStatus,
        simulatorMode,
        setSimulatorMode,
        askScanBeforeErase,
        setAskScanBeforeErase,
        telemetry,
        config,
        lastError,
        pendingEraseZone,
        setPendingEraseZone,
        connectToRobot,
        disconnectRobot,
        sendJog,
        sendGoto,
        sendHome,
        sendSetZero,
        sendErase,
        sendPause,
        sendResume,
        sendStop,
        sendSolenoid,
        sendMotors,
        sendCheckDrivers,
        fetchConfig,
        saveConfig,
      }}
    >
      {children}
    </RobotContext.Provider>
  );
};

export function useRobot(): RobotContextValue {
  const ctx = useContext(RobotContext);
  if (!ctx) throw new Error('useRobot debe usarse dentro de RobotProvider');
  return ctx;
}
