import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors } from '../theme/colors';
import { useRobot } from '../services/RobotContext';

const STATE_LABELS: Record<string, { label: string; color: string }> = {
  IDLE: { label: 'LISTO', color: Colors.accent },
  JOG: { label: 'MOVIENDO', color: Colors.primary },
  GOTO: { label: 'YENDO A PUNTO', color: Colors.primary },
  HOMING: { label: 'HOMING', color: Colors.warning },
  ERASE: { label: 'BORRANDO', color: Colors.purple },
  PAUSED: { label: 'EN PAUSA', color: Colors.warning },
  ALARM: { label: 'ALARMA', color: Colors.danger },
};

export const TopStatusBar: React.FC<{ onPressConnection?: () => void }> = ({
  onPressConnection,
}) => {
  const { connectionStatus, telemetry, sendStop } = useRobot();

  const stateMeta = STATE_LABELS[telemetry.state] ?? STATE_LABELS.IDLE;
  const statusText =
    telemetry.state === 'ERASE' || telemetry.state === 'HOMING'
      ? `${stateMeta.label} ${telemetry.progress}%`
      : stateMeta.label;

  const connBadge = (() => {
    switch (connectionStatus) {
      case 'connected':
        return { text: 'ESP32 WiFi', color: Colors.accent };
      case 'connecting':
        return { text: 'Conectando...', color: Colors.warning };
      case 'simulator':
        return { text: 'Simulador', color: Colors.primary };
      default:
        return { text: 'Sin conexión', color: Colors.danger };
    }
  })();

  const handleStop = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    sendStop();
  };

  return (
    <View style={styles.container}>
      <View style={styles.leftCol}>
        <View style={styles.badgesRow}>
          <TouchableOpacity
            onPress={onPressConnection}
            activeOpacity={0.7}
            style={[styles.pill, { borderColor: connBadge.color }]}
          >
            <View style={[styles.dot, { backgroundColor: connBadge.color }]} />
            <Text style={styles.pillText}>{connBadge.text}</Text>
          </TouchableOpacity>

          <View style={[styles.pill, { borderColor: stateMeta.color }]}>
            <Text style={[styles.pillText, { color: stateMeta.color }]}>
              {statusText}
            </Text>
          </View>
        </View>

        <View style={styles.coordsRow}>
          <Text style={styles.coordText}>
            X: {(telemetry.x / 10).toFixed(1)} cm
            <Text style={styles.coordMm}> ({Math.round(telemetry.x)} mm)</Text>
          </Text>
          <Text style={styles.coordSep}>|</Text>
          <Text style={styles.coordText}>
            Y: {(telemetry.y / 10).toFixed(1)} cm
            <Text style={styles.coordMm}> ({Math.round(telemetry.y)} mm)</Text>
          </Text>
          <Text style={styles.coordSep}>|</Text>
          <Text
            style={[
              styles.solenoidText,
              { color: telemetry.solenoidDown ? Colors.warning : Colors.textMuted },
            ]}
          >
            {telemetry.solenoidDown ? 'BORRADOR ABAJO' : 'ARRIBA'}
          </Text>
        </View>
      </View>

      <TouchableOpacity
        onPress={handleStop}
        activeOpacity={0.8}
        style={styles.stopButton}
      >
        <Text style={styles.stopText}>PARO</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 10,
  },
  leftCol: {
    flex: 1,
    gap: 4,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: Colors.bg,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  pillText: {
    color: Colors.text,
    fontSize: 11,
    fontWeight: '700',
  },
  coordsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  coordText: {
    color: Colors.text,
    fontSize: 12,
    fontWeight: '600',
  },
  coordMm: {
    color: Colors.textMuted,
    fontSize: 10,
    fontWeight: '400',
  },
  coordSep: {
    color: Colors.border,
    fontSize: 12,
  },
  solenoidText: {
    fontSize: 10,
    fontWeight: '700',
  },
  stopButton: {
    backgroundColor: Colors.danger,
    borderWidth: 2,
    borderColor: '#FCA5A5',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 74,
  },
  stopText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 14,
    letterSpacing: 0.8,
  },
});
