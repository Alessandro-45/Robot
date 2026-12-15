import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { Colors } from '../theme/colors';

export type AxisLock = 'free' | 'x' | 'y';

interface VirtualJoystickProps {
  size?: number;
  maxSpeedMmS: number;
  axisLock: AxisLock;
  onVectorChange: (vx: number, vy: number, isRelease?: boolean) => void;
}

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  size = 228,
  maxSpeedMmS,
  axisLock,
  onVectorChange,
}) => {
  const radius = size / 2;
  const knobRadius = 34;
  const maxTravel = radius - knobRadius - 10;

  const [knob, setKnob] = useState({ dx: 0, dy: 0 });
  const axisLockRef = useRef<AxisLock>(axisLock);
  const maxSpeedRef = useRef<number>(maxSpeedMmS);
  const onVectorRef = useRef(onVectorChange);

  axisLockRef.current = axisLock;
  maxSpeedRef.current = maxSpeedMmS;
  onVectorRef.current = onVectorChange;

  const computeAndEmit = (rawDx: number, rawDy: number, isRelease = false) => {
    let dx = axisLockRef.current === 'y' ? 0 : rawDx;
    let dy = axisLockRef.current === 'x' ? 0 : rawDy;

    const dist = Math.hypot(dx, dy);
    if (dist > maxTravel && dist > 0) {
      dx = (dx / dist) * maxTravel;
      dy = (dy / dist) * maxTravel;
    }

    // Zona muerta pequena en el centro (8%)
    const normX = Math.abs(dx / maxTravel) < 0.08 ? 0 : dx / maxTravel;
    const normY = Math.abs(dy / maxTravel) < 0.08 ? 0 : dy / maxTravel;

    setKnob({ dx, dy });

    // En pantalla +Y es hacia abajo; en la pizarra +Y es hacia arriba (invertimos signo Y)
    const vx = normX * maxSpeedRef.current;
    const vy = -normY * maxSpeedRef.current;
    onVectorRef.current(vx, vy, isRelease);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          computeAndEmit(0, 0, false);
        },
        onPanResponderMove: (_evt, gestureState) => {
          computeAndEmit(gestureState.dx, gestureState.dy, false);
        },
        onPanResponderRelease: () => {
          setKnob({ dx: 0, dy: 0 });
          onVectorRef.current(0, 0, true);
        },
        onPanResponderTerminate: () => {
          setKnob({ dx: 0, dy: 0 });
          onVectorRef.current(0, 0, true);
        },
      }),
    [maxTravel],
  );

  const pct = Math.min(100, Math.round((Math.hypot(knob.dx, knob.dy) / maxTravel) * 100));

  return (
    <View style={styles.wrapper}>
      <View
        {...panResponder.panHandlers}
        style={[styles.pad, { width: size, height: size, borderRadius: radius }]}
      >
        <Svg width={size} height={size}>
          <Circle
            cx={radius}
            cy={radius}
            r={radius - 4}
            fill={Colors.surface}
            stroke={Colors.border}
            strokeWidth={2}
          />
          <Circle
            cx={radius}
            cy={radius}
            r={maxTravel * 0.55}
            fill="none"
            stroke={Colors.surfaceAlt}
            strokeWidth={1.5}
            strokeDasharray="4,4"
          />
          <Line
            x1={16}
            y1={radius}
            x2={size - 16}
            y2={radius}
            stroke={axisLock === 'y' ? Colors.surfaceAlt : Colors.border}
            strokeWidth={1.5}
          />
          <Line
            x1={radius}
            y1={16}
            x2={radius}
            y2={size - 16}
            stroke={axisLock === 'x' ? Colors.surfaceAlt : Colors.border}
            strokeWidth={1.5}
          />
          {(knob.dx !== 0 || knob.dy !== 0) && (
            <Line
              x1={radius}
              y1={radius}
              x2={radius + knob.dx}
              y2={radius + knob.dy}
              stroke={Colors.primary}
              strokeWidth={4}
              strokeLinecap="round"
            />
          )}
          <Circle
            cx={radius + knob.dx}
            cy={radius + knob.dy}
            r={knobRadius}
            fill={pct > 0 ? Colors.primary : Colors.surfaceAlt}
            stroke={pct > 0 ? '#E0F2FE' : Colors.primary}
            strokeWidth={3}
          />
        </Svg>

        <Text style={[styles.dirLabel, { top: 8 }]}>+Y</Text>
        <Text style={[styles.dirLabel, { bottom: 8 }]}>-Y</Text>
        <Text style={[styles.dirLabel, { left: 10, top: radius - 8 }]}>-X</Text>
        <Text style={[styles.dirLabel, { right: 10, top: radius - 8 }]}>+X</Text>
      </View>

      <Text style={styles.powerText}>
        Potencia: {pct}% &middot; Vel. máx: {maxSpeedMmS} mm/s
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    gap: 8,
  },
  pad: {
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  dirLabel: {
    position: 'absolute',
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  powerText: {
    color: Colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
});
