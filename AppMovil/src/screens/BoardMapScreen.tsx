import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Dimensions,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Circle, Line, Polyline, Rect } from 'react-native-svg';
import { Colors } from '../theme/colors';
import { useRobot } from '../services/RobotContext';
import { EraseZone } from '../types/robot';

type MapTouchMode = 'goto' | 'zone';

export const BoardMapScreen: React.FC<{ onOpenScanner: () => void }> = ({
  onOpenScanner,
}) => {
  const {
    telemetry,
    config,
    askScanBeforeErase,
    setPendingEraseZone,
    sendGoto,
    sendErase,
    sendPause,
    sendResume,
    sendStop,
    sendHome,
  } = useRobot();

  const boardW = telemetry.board.w || config.widthMm || 1700;
  const boardH = telemetry.board.h || config.heightMm || 700;
  const eraseStep = config.eraseStepMm || telemetry.board.step || 35;

  const canvasW = Math.min(Dimensions.get('window').width - 48, 560);
  const canvasH = Math.round(canvasW * (boardH / boardW));

  const [touchMode, setTouchMode] = useState<MapTouchMode>('zone');
  const [zone, setZone] = useState<EraseZone>({
    x1: 0,
    y1: 0,
    x2: boardW,
    y2: boardH,
  });

  const touchModeRef = useRef<MapTouchMode>(touchMode);
  const boardWRef = useRef(boardW);
  const boardHRef = useRef(boardH);
  touchModeRef.current = touchMode;
  boardWRef.current = boardW;
  boardHRef.current = boardH;

  const dragStartMmRef = useRef<{ x: number; y: number } | null>(null);

  const pxToMm = (px: number, py: number) => {
    const x = Math.max(0, Math.min(boardWRef.current, (px / canvasW) * boardWRef.current));
    // En la pizarra Y=0 esta abajo, en pantalla Y=0 esta arriba
    const y = Math.max(
      0,
      Math.min(boardHRef.current, ((canvasH - py) / canvasH) * boardHRef.current),
    );
    return { x, y };
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          const pt = pxToMm(locationX, locationY);
          if (touchModeRef.current === 'goto') {
            sendGoto(Math.round(pt.x), Math.round(pt.y));
          } else {
            dragStartMmRef.current = pt;
            setZone({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
          }
        },
        onPanResponderMove: (evt) => {
          if (touchModeRef.current !== 'zone' || !dragStartMmRef.current) return;
          const { locationX, locationY } = evt.nativeEvent;
          const pt = pxToMm(locationX, locationY);
          const s = dragStartMmRef.current;
          setZone({
            x1: Math.min(s.x, pt.x),
            y1: Math.min(s.y, pt.y),
            x2: Math.max(s.x, pt.x),
            y2: Math.max(s.y, pt.y),
          });
        },
        onPanResponderRelease: () => {
          dragStartMmRef.current = null;
        },
      }),
    [canvasH, canvasW, sendGoto],
  );

  // Coordenadas en pixeles para dibujar
  const headPxX = (telemetry.x / boardW) * canvasW;
  const headPxY = canvasH - (telemetry.y / boardH) * canvasH;

  const zx1 = (Math.min(zone.x1, zone.x2) / boardW) * canvasW;
  const zx2 = (Math.max(zone.x1, zone.x2) / boardW) * canvasW;
  const zyTop = canvasH - (Math.max(zone.y1, zone.y2) / boardH) * canvasH;
  const zyBot = canvasH - (Math.min(zone.y1, zone.y2) / boardH) * canvasH;

  // Previsualizacion de trayectoria zigzag dentro de la zona
  const zigzagPoints = useMemo(() => {
    const xMin = Math.min(zone.x1, zone.x2);
    const xMax = Math.max(zone.x1, zone.x2);
    const yMin = Math.min(zone.y1, zone.y2);
    const yMax = Math.max(zone.y1, zone.y2);
    if (xMax - xMin < 20 || yMax - yMin < 20) return '';

    const pts: string[] = [];
    let right = true;
    const step = Math.max(20, eraseStep);
    for (let y = yMin; y <= yMax + 0.5; y += step) {
      const clampedY = Math.min(yMax, y);
      const py = canvasH - (clampedY / boardH) * canvasH;
      const pLeft = (xMin / boardW) * canvasW;
      const pRight = (xMax / boardW) * canvasW;
      if (right) {
        pts.push(`${pLeft.toFixed(1)},${py.toFixed(1)}`);
        pts.push(`${pRight.toFixed(1)},${py.toFixed(1)}`);
      } else {
        pts.push(`${pRight.toFixed(1)},${py.toFixed(1)}`);
        pts.push(`${pLeft.toFixed(1)},${py.toFixed(1)}`);
      }
      right = !right;
      if (clampedY >= yMax) break;
    }
    return pts.join(' ');
  }, [boardH, boardW, canvasH, canvasW, eraseStep, zone]);

  const requestErase = (targetZone: EraseZone, label: string) => {
    const xMin = Math.min(targetZone.x1, targetZone.x2);
    const xMax = Math.max(targetZone.x1, targetZone.x2);
    const yMin = Math.min(targetZone.y1, targetZone.y2);
    const yMax = Math.max(targetZone.y1, targetZone.y2);
    if (xMax - xMin < 20 || yMax - yMin < 20) {
      Alert.alert(
        'Zona muy pequeña',
        'Arrastra sobre la pizarra para seleccionar un área válida o usa un preajuste.',
      );
      return;
    }
    const cleanZone: EraseZone = { x1: xMin, y1: yMin, x2: xMax, y2: yMax };

    if (!askScanBeforeErase) {
      sendErase(cleanZone, eraseStep);
      return;
    }

    Alert.alert(
      `¿Escanear antes de ${label}?`,
      'Puedes tomar una foto de la pizarra para guardarla en PDF/Drive antes de borrar las anotaciones.',
      [
        {
          text: 'Escanear primero',
          onPress: () => {
            setPendingEraseZone(cleanZone);
            onOpenScanner();
          },
        },
        {
          text: 'Borrar ahora',
          style: 'destructive',
          onPress: () => sendErase(cleanZone, eraseStep),
        },
        { text: 'Cancelar', style: 'cancel' },
      ],
    );
  };

  const gridLinesX = [];
  for (let gx = 100; gx < boardW; gx += 100) {
    gridLinesX.push((gx / boardW) * canvasW);
  }
  const gridLinesY = [];
  for (let gy = 100; gy < boardH; gy += 100) {
    gridLinesY.push(canvasH - (gy / boardH) * canvasH);
  }

  const isErasing = telemetry.state === 'ERASE';
  const isPaused = telemetry.state === 'PAUSED';

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.cardTitle}>
            Pizarra ({(boardW / 1000).toFixed(2)} m × {(boardH / 1000).toFixed(2)} m)
          </Text>
          <View style={styles.modeSwitch}>
            <TouchableOpacity
              onPress={() => setTouchMode('zone')}
              style={[styles.modeBtn, touchMode === 'zone' && styles.modeBtnActive]}
            >
              <Text
                style={[
                  styles.modeBtnText,
                  touchMode === 'zone' && styles.modeBtnTextActive,
                ]}
              >
                Dibujar Zona
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setTouchMode('goto')}
              style={[styles.modeBtn, touchMode === 'goto' && styles.modeBtnActive]}
            >
              <Text
                style={[
                  styles.modeBtnText,
                  touchMode === 'goto' && styles.modeBtnTextActive,
                ]}
              >
                Ir a Punto
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.helperText}>
          {touchMode === 'zone'
            ? 'Arrastra el dedo sobre la pizarra blanca para definir la zona a borrar.'
            : 'Toca cualquier punto sobre la pizarra para mover el cabezal allí.'}
        </Text>

        {/* Mapa SVG interactivo */}
        <View style={styles.boardFrame}>
          <View {...panResponder.panHandlers} style={{ width: canvasW, height: canvasH }}>
            <Svg width={canvasW} height={canvasH}>
              <Rect
                x={0}
                y={0}
                width={canvasW}
                height={canvasH}
                fill={Colors.boardBg}
                rx={4}
              />
              {gridLinesX.map((px, i) => (
                <Line
                  key={`gx_${i}`}
                  x1={px}
                  y1={0}
                  x2={px}
                  y2={canvasH}
                  stroke={Colors.boardGrid}
                  strokeWidth={1}
                />
              ))}
              {gridLinesY.map((py, i) => (
                <Line
                  key={`gy_${i}`}
                  x1={0}
                  y1={py}
                  x2={canvasW}
                  y2={py}
                  stroke={Colors.boardGrid}
                  strokeWidth={1}
                />
              ))}

              {/* Zona seleccionada */}
              {zx2 - zx1 > 2 && zyBot - zyTop > 2 && (
                <Rect
                  x={zx1}
                  y={zyTop}
                  width={zx2 - zx1}
                  height={zyBot - zyTop}
                  fill="rgba(56, 189, 248, 0.22)"
                  stroke="#0284C7"
                  strokeWidth={2}
                />
              )}

              {/* Trayectoria Zigzag */}
              {zigzagPoints.length > 0 && (
                <Polyline
                  points={zigzagPoints}
                  fill="none"
                  stroke="rgba(168, 85, 247, 0.65)"
                  strokeWidth={1.5}
                  strokeDasharray="4,3"
                />
              )}

              {/* Posicion del carro */}
              <Circle
                cx={headPxX}
                cy={headPxY}
                r={9}
                fill={telemetry.solenoidDown ? Colors.warning : Colors.primaryDark}
                stroke="#0F172A"
                strokeWidth={2}
              />
            </Svg>
          </View>
        </View>

        <Text style={styles.zoneInfo}>
          Zona: X [{Math.round(zone.x1 / 10)}–{Math.round(zone.x2 / 10)} cm] · Y [
          {Math.round(zone.y1 / 10)}–{Math.round(zone.y2 / 10)} cm] · Paso:{' '}
          {(eraseStep / 10).toFixed(1)} cm
        </Text>

        {/* Preajustes rapidos */}
        <View style={styles.presetsRow}>
          <TouchableOpacity
            onPress={() => setZone({ x1: 0, y1: 0, x2: boardW, y2: boardH })}
            style={styles.presetChip}
          >
            <Text style={styles.presetText}>Completa</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setZone({ x1: 0, y1: 0, x2: boardW * 0.5, y2: boardH })}
            style={styles.presetChip}
          >
            <Text style={styles.presetText}>Mitad Izq.</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setZone({ x1: boardW * 0.5, y1: 0, x2: boardW, y2: boardH })}
            style={styles.presetChip}
          >
            <Text style={styles.presetText}>Mitad Der.</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() =>
              setZone({
                x1: boardW * 0.25,
                y1: 0,
                x2: boardW * 0.75,
                y2: boardH,
              })
            }
            style={styles.presetChip}
          >
            <Text style={styles.presetText}>Centro</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Controles de ejecucion */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Rutinas Automáticas de Borrado</Text>

        {(isErasing || isPaused) && (
          <View style={styles.progressBox}>
            <View style={styles.progressBarBg}>
              <View
                style={[styles.progressBarFill, { width: `${telemetry.progress}%` }]}
              />
            </View>
            <Text style={styles.progressLabel}>
              {isPaused ? 'En pausa' : 'Borrando en zigzag'}: {telemetry.progress}%
            </Text>
            <View style={styles.actionsRow}>
              <TouchableOpacity
                onPress={isPaused ? sendResume : sendPause}
                style={styles.warnBtn}
              >
                <Text style={styles.actionText}>
                  {isPaused ? 'Reanudar' : 'Pausar'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={sendStop} style={styles.dangerBtn}>
                <Text style={styles.actionText}>Cancelar Borrado</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        <View style={styles.actionsRow}>
          <TouchableOpacity
            disabled={isErasing}
            onPress={() => requestErase(zone, 'borrar la zona')}
            style={[styles.primaryBtn, isErasing && styles.disabledBtn]}
          >
            <Text style={styles.actionText}>Borrar Zona Seleccionada</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            disabled={isErasing}
            onPress={() =>
              requestErase({ x1: 0, y1: 0, x2: boardW, y2: boardH }, 'borrar toda la pizarra')
            }
            style={[styles.purpleBtn, isErasing && styles.disabledBtn]}
          >
            <Text style={styles.actionText}>Borrado Completo (1.7 × 0.7 m)</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity onPress={sendHome} style={styles.secondaryBtn}>
          <Text style={styles.secondaryBtnText}>Ir a Origen (Homing 0,0)</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: 12, gap: 12, paddingBottom: 24 },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  cardTitle: { color: Colors.text, fontSize: 15, fontWeight: '700' },
  modeSwitch: { flexDirection: 'row', gap: 6 },
  modeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  modeBtnActive: { borderColor: Colors.primary, backgroundColor: Colors.surfaceAlt },
  modeBtnText: { color: Colors.textMuted, fontSize: 11, fontWeight: '700' },
  modeBtnTextActive: { color: Colors.primary },
  helperText: { color: Colors.textMuted, fontSize: 12 },
  boardFrame: {
    alignItems: 'center',
    padding: 8,
    backgroundColor: Colors.bg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  zoneInfo: { color: Colors.textMuted, fontSize: 11, textAlign: 'center' },
  presetsRow: { flexDirection: 'row', gap: 6 },
  presetChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: Colors.surfaceAlt,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  presetText: { color: Colors.text, fontSize: 11, fontWeight: '700' },
  progressBox: {
    backgroundColor: Colors.bg,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.purple,
    gap: 8,
  },
  progressBarBg: {
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.surfaceAlt,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: Colors.purple,
  },
  progressLabel: { color: Colors.text, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  actionsRow: { flexDirection: 'row', gap: 8 },
  primaryBtn: {
    flex: 1,
    backgroundColor: Colors.primaryDark,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
  },
  purpleBtn: {
    flex: 1,
    backgroundColor: '#7E22CE',
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
  },
  warnBtn: {
    flex: 1,
    backgroundColor: '#B45309',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  dangerBtn: {
    flex: 1,
    backgroundColor: Colors.dangerDark,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  disabledBtn: { opacity: 0.45 },
  actionText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  secondaryBtn: {
    backgroundColor: Colors.surfaceAlt,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 11,
    alignItems: 'center',
  },
  secondaryBtnText: { color: Colors.text, fontSize: 12, fontWeight: '700' },
});
