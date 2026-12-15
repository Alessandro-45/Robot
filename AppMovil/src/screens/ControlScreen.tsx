import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors } from '../theme/colors';
import { useRobot } from '../services/RobotContext';
import { AxisLock, VirtualJoystick } from '../components/VirtualJoystick';

const SPEED_PRESETS = [15, 30, 50, 75];

export const ControlScreen: React.FC = () => {
  const {
    telemetry,
    config,
    sendJog,
    sendGoto,
    sendSolenoid,
    sendMotors,
    sendHome,
    sendSetZero,
    sendCheckDrivers,
  } = useRobot();

  const [axisLock, setAxisLock] = useState<AxisLock>('free');
  const [jogSpeed, setJogSpeed] = useState<number>(config.maxSpeedMmS || 50);

  const nudge = (dx: number, dy: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const targetX = Math.max(0, Math.min(telemetry.board.w, telemetry.x + dx));
    const targetY = Math.max(0, Math.min(telemetry.board.h, telemetry.y + dy));
    sendGoto(targetX, targetY);
  };

  const toggleSolenoid = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    sendSolenoid(!telemetry.solenoidDown);
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Joystick 360 + Selector de restriccion de ejes */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Movimiento Libre 360°</Text>
          <View style={styles.lockRow}>
            {(
              [
                { id: 'free', label: 'Libre' },
                { id: 'x', label: 'Solo X' },
                { id: 'y', label: 'Solo Y' },
              ] as const
            ).map((opt) => (
              <TouchableOpacity
                key={opt.id}
                onPress={() => setAxisLock(opt.id)}
                style={[styles.lockBtn, axisLock === opt.id && styles.lockBtnActive]}
              >
                <Text
                  style={[
                    styles.lockBtnText,
                    axisLock === opt.id && styles.lockBtnTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.joystickCenter}>
          <VirtualJoystick
            size={232}
            maxSpeedMmS={jogSpeed}
            axisLock={axisLock}
            onVectorChange={(vx, vy, isRelease) => sendJog(vx, vy, Boolean(isRelease))}
          />
        </View>

        {/* Velocidad del joystick */}
        <View style={styles.speedRow}>
          <Text style={styles.subLabel}>Velocidad:</Text>
          {SPEED_PRESETS.map((spd) => (
            <TouchableOpacity
              key={spd}
              onPress={() => setJogSpeed(spd)}
              style={[styles.speedChip, jogSpeed === spd && styles.speedChipActive]}
            >
              <Text
                style={[
                  styles.speedChipText,
                  jogSpeed === spd && styles.speedChipTextActive,
                ]}
              >
                {spd} mm/s
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Actuador Borrador (Solenoide 12V) */}
      <TouchableOpacity
        onPress={toggleSolenoid}
        activeOpacity={0.85}
        style={[
          styles.solenoidButton,
          telemetry.solenoidDown ? styles.solenoidDown : styles.solenoidUp,
        ]}
      >
        <Text style={styles.solenoidTitle}>
          {telemetry.solenoidDown
            ? 'BORRADOR ABAJO (BORRANDO)'
            : 'BORRADOR ARRIBA (REPOSO)'}
        </Text>
        <Text style={styles.solenoidSubtitle}>
          {telemetry.solenoidDown
            ? 'Toca para levantar el solenoide y mover sin borrar'
            : 'Toca para bajar el solenoide y borrar mientras conduces'}
        </Text>
      </TouchableOpacity>

      {/* Pasos precisos (Nudge) */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Desplazamiento Preciso</Text>
        <View style={styles.nudgeGrid}>
          <View style={styles.nudgeRow}>
            <TouchableOpacity onPress={() => nudge(-50, 0)} style={styles.nudgeBtn}>
              <Text style={styles.nudgeText}>-50 mm X</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => nudge(-10, 0)} style={styles.nudgeBtn}>
              <Text style={styles.nudgeText}>-10 mm X</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => nudge(10, 0)} style={styles.nudgeBtn}>
              <Text style={styles.nudgeText}>+10 mm X</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => nudge(50, 0)} style={styles.nudgeBtn}>
              <Text style={styles.nudgeText}>+50 mm X</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.nudgeRow}>
            <TouchableOpacity onPress={() => nudge(0, -50)} style={styles.nudgeBtn}>
              <Text style={styles.nudgeText}>-50 mm Y</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => nudge(0, -10)} style={styles.nudgeBtn}>
              <Text style={styles.nudgeText}>-10 mm Y</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => nudge(0, 10)} style={styles.nudgeBtn}>
              <Text style={styles.nudgeText}>+10 mm Y</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => nudge(0, 50)} style={styles.nudgeBtn}>
              <Text style={styles.nudgeText}>+50 mm Y</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Origen y Motores */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Origen, Motores y Diagnóstico</Text>
        <View style={styles.actionsRow}>
          <TouchableOpacity onPress={sendHome} style={styles.actionBtnPrimary}>
            <Text style={styles.actionBtnText}>Homing Automático</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={sendSetZero} style={styles.actionBtn}>
            <Text style={styles.actionBtnText}>Fijar (0,0) Aquí</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.actionsRow}>
          <TouchableOpacity
            onPress={() => sendMotors(!telemetry.motorsEnabled)}
            style={[
              styles.actionBtn,
              telemetry.motorsEnabled && { borderColor: Colors.accent },
            ]}
          >
            <Text style={styles.actionBtnText}>
              {telemetry.motorsEnabled ? 'Liberar Motores (OFF)' : 'Energizar Motores (ON)'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={sendCheckDrivers} style={styles.actionBtn}>
            <Text style={styles.actionBtnText}>Test SPI Drivers</Text>
          </TouchableOpacity>
        </View>

        {/* Sensores */}
        <View style={styles.diagGrid}>
          {[
            { label: 'X Mín (D25)', active: telemetry.limits.xMin },
            { label: 'X Máx (D26)', active: telemetry.limits.xMax },
            { label: 'Y Mín (D14)', active: telemetry.limits.yMin },
            { label: 'Y Máx (D13)', active: telemetry.limits.yMax },
            { label: 'TMC5160 X', active: telemetry.drivers.x, okStyle: true },
            { label: 'TMC5160 Y', active: telemetry.drivers.y, okStyle: true },
          ].map((item) => {
            const color = item.okStyle
              ? item.active
                ? Colors.accent
                : Colors.danger
              : item.active
                ? Colors.warning
                : Colors.textMuted;
            return (
              <View key={item.label} style={[styles.diagPill, { borderColor: color }]}>
                <View style={[styles.diagDot, { backgroundColor: color }]} />
                <Text style={styles.diagText}>{item.label}</Text>
              </View>
            );
          })}
        </View>
        <Text style={styles.msgText}>Mensaje ESP32: {telemetry.msg}</Text>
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
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  cardTitle: { color: Colors.text, fontSize: 15, fontWeight: '700' },
  lockRow: { flexDirection: 'row', gap: 6 },
  lockBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  lockBtnActive: { borderColor: Colors.primary, backgroundColor: Colors.surfaceAlt },
  lockBtnText: { color: Colors.textMuted, fontSize: 11, fontWeight: '600' },
  lockBtnTextActive: { color: Colors.primary },
  joystickCenter: { alignItems: 'center', paddingVertical: 4 },
  speedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  subLabel: { color: Colors.textMuted, fontSize: 12, fontWeight: '600' },
  speedChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  speedChipActive: { borderColor: Colors.primary, backgroundColor: Colors.surfaceAlt },
  speedChipText: { color: Colors.textMuted, fontSize: 11, fontWeight: '700' },
  speedChipTextActive: { color: Colors.primary },
  solenoidButton: {
    borderRadius: 14,
    padding: 14,
    borderWidth: 2,
    alignItems: 'center',
    gap: 3,
  },
  solenoidUp: { backgroundColor: Colors.surface, borderColor: Colors.border },
  solenoidDown: { backgroundColor: '#451A03', borderColor: Colors.warning },
  solenoidTitle: { color: Colors.text, fontSize: 15, fontWeight: '800' },
  solenoidSubtitle: { color: Colors.textMuted, fontSize: 12, textAlign: 'center' },
  nudgeGrid: { gap: 8 },
  nudgeRow: { flexDirection: 'row', gap: 6 },
  nudgeBtn: {
    flex: 1,
    backgroundColor: Colors.surfaceAlt,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 9,
    alignItems: 'center',
  },
  nudgeText: { color: Colors.text, fontSize: 11, fontWeight: '700' },
  actionsRow: { flexDirection: 'row', gap: 8 },
  actionBtnPrimary: {
    flex: 1,
    backgroundColor: Colors.primaryDark,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  actionBtn: {
    flex: 1,
    backgroundColor: Colors.surfaceAlt,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 11,
    alignItems: 'center',
  },
  actionBtnText: { color: Colors.text, fontSize: 12, fontWeight: '700' },
  diagGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  diagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: Colors.bg,
  },
  diagDot: { width: 7, height: 7, borderRadius: 4 },
  diagText: { color: Colors.text, fontSize: 11, fontWeight: '600' },
  msgText: { color: Colors.textMuted, fontSize: 11, marginTop: 2 },
});
