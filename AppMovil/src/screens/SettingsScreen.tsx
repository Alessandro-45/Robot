import React, { useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Colors } from '../theme/colors';
import { useRobot } from '../services/RobotContext';

export const SettingsScreen: React.FC = () => {
  const {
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
    connectToRobot,
    disconnectRobot,
    fetchConfig,
    saveConfig,
  } = useRobot();

  const [hostInput, setHostInput] = useState(host);
  const [staSsid, setStaSsid] = useState(config.staSsid);
  const [staPass, setStaPass] = useState('');
  const [widthMm, setWidthMm] = useState(String(config.widthMm));
  const [heightMm, setHeightMm] = useState(String(config.heightMm));
  const [stepsPerMm, setStepsPerMm] = useState(String(config.stepsPerMm));
  const [maxSpeedMmS, setMaxSpeedMmS] = useState(String(config.maxSpeedMmS));
  const [accelMmS2, setAccelMmS2] = useState(String(config.accelMmS2));
  const [currentMa, setCurrentMa] = useState(String(config.currentMa));
  const [eraseStepMm, setEraseStepMm] = useState(String(config.eraseStepMm));
  const [invertX, setInvertX] = useState(config.invertX);
  const [invertY, setInvertY] = useState(config.invertY);
  const [softLimits, setSoftLimits] = useState(config.softLimits);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setHostInput(host);
  }, [host]);

  useEffect(() => {
    setStaSsid(config.staSsid);
    setWidthMm(String(config.widthMm));
    setHeightMm(String(config.heightMm));
    setStepsPerMm(String(config.stepsPerMm));
    setMaxSpeedMmS(String(config.maxSpeedMmS));
    setAccelMmS2(String(config.accelMmS2));
    setCurrentMa(String(config.currentMa));
    setEraseStepMm(String(config.eraseStepMm));
    setInvertX(config.invertX);
    setInvertY(config.invertY);
    setSoftLimits(config.softLimits);
  }, [config]);

  const handleSaveWifi = async () => {
    setSaving(true);
    const ok = await saveConfig({
      staSsid: staSsid.trim(),
      staPass,
      reconnectWifi: true,
    });
    setSaving(false);
    if (ok) {
      Alert.alert(
        'WiFi guardado en ESP32',
        'El ESP32 intentará conectarse a esa red manteniendo RobotPizarra-AP como respaldo.',
      );
    } else {
      Alert.alert('Error', 'No se pudo enviar la configuración WiFi al ESP32.');
    }
  };

  const handleSaveMechanics = async () => {
    const parsedCurr = Number(currentMa);
    if (parsedCurr > 500) {
      Alert.alert(
        'Advertencia de Hardware (VM 24V)',
        `Configuraste ${parsedCurr} mA. Recuerda que según NOTAS_PROYECTO.md debes tener soldados los capacitores de 100 µF / 35 V en VM antes de superar 400 mA.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Guardar igual', onPress: () => commitMechanics() },
        ],
      );
      return;
    }
    await commitMechanics();
  };

  const commitMechanics = async () => {
    setSaving(true);
    const ok = await saveConfig({
      widthMm: Number(widthMm) || 1700,
      heightMm: Number(heightMm) || 700,
      stepsPerMm: Number(stepsPerMm) || 160,
      maxSpeedMmS: Number(maxSpeedMmS) || 50,
      accelMmS2: Number(accelMmS2) || 150,
      currentMa: Number(currentMa) || 400,
      eraseStepMm: Number(eraseStepMm) || 35,
      invertX,
      invertY,
      softLimits,
    });
    setSaving(false);
    Alert.alert(
      ok ? 'Calibración guardada' : 'Error',
      ok
        ? 'Parámetros guardados en la memoria interna del robot.'
        : 'No se pudo contactar con el ESP32.',
    );
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Modo Simulador y Conexion Directa */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Conexión con el Robot ESP32</Text>

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Modo Simulador Virtual</Text>
            <Text style={styles.subText}>
              Prueba Joystick, Mapa 2D y Escáner sin tener el ESP32 encendido.
            </Text>
          </View>
          <Switch
            value={simulatorMode}
            onValueChange={setSimulatorMode}
            trackColor={{ false: Colors.border, true: Colors.primaryDark }}
            thumbColor="#fff"
          />
        </View>

        <Text style={styles.label}>IP o Host del ESP32</Text>
        <TextInput
          value={hostInput}
          onChangeText={(t) => {
            setHostInput(t);
            setHost(t);
          }}
          placeholder="192.168.4.1 o robotpizarra.local"
          placeholderTextColor={Colors.textMuted}
          autoCapitalize="none"
          style={styles.input}
        />

        <View style={styles.rowGap}>
          <TouchableOpacity
            onPress={() => {
              setHostInput('192.168.4.1');
              connectToRobot('192.168.4.1');
            }}
            style={styles.chipBtn}
          >
            <Text style={styles.chipText}>AP: 192.168.4.1</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              setHostInput('robotpizarra.local');
              connectToRobot('robotpizarra.local');
            }}
            style={styles.chipBtn}
          >
            <Text style={styles.chipText}>robotpizarra.local</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.rowGap}>
          <TouchableOpacity
            onPress={() => connectToRobot(hostInput)}
            style={styles.primaryBtn}
          >
            <Text style={styles.btnText}>
              {connectionStatus === 'connected' ? 'Reconectar ESP32' : 'Conectar a ESP32'}
            </Text>
          </TouchableOpacity>
          {connectionStatus === 'connected' && (
            <TouchableOpacity onPress={disconnectRobot} style={styles.secondaryBtn}>
              <Text style={styles.btnText}>Desconectar</Text>
            </TouchableOpacity>
          )}
        </View>

        {telemetry.wifi.staConnected && telemetry.wifi.staIp ? (
          <Text style={styles.okText}>
            ESP32 conectado a "{telemetry.wifi.staSsid}" con IP: {telemetry.wifi.staIp}
          </Text>
        ) : null}
        {lastError ? <Text style={styles.errText}>{lastError}</Text> : null}
      </View>

      {/* Guia Hotspot para Google Drive + Red WiFi del ESP32 */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Red WiFi para usar Google Drive en el Aula</Text>
        <Text style={styles.subText}>
          Recomendado: activa el Hotspot (Zona WiFi) de tu teléfono e ingresa sus datos
          aquí mientras estés conectado al AP del robot (192.168.4.1). Así controlarás el
          robot y mantendrás tus datos móviles activos para subir los PDFs a Google Drive.
        </Text>

        <TextInput
          value={staSsid}
          onChangeText={setStaSsid}
          placeholder="Nombre de tu Hotspot o WiFi del aula (SSID)"
          placeholderTextColor={Colors.textMuted}
          autoCapitalize="none"
          style={styles.input}
        />
        <TextInput
          value={staPass}
          onChangeText={setStaPass}
          placeholder={
            config.hasStaPass
              ? 'Contraseña guardada (escribe una nueva para cambiarla)'
              : 'Contraseña del Hotspot / WiFi'
          }
          placeholderTextColor={Colors.textMuted}
          secureTextEntry
          autoCapitalize="none"
          style={styles.input}
        />
        <TouchableOpacity
          disabled={saving}
          onPress={handleSaveWifi}
          style={styles.primaryBtn}
        >
          <Text style={styles.btnText}>Guardar Red WiFi en ESP32</Text>
        </TouchableOpacity>
      </View>

      {/* Preferencias y Calibracion Mecanica */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Calibración Mecánica y Flujo</Text>
          <TouchableOpacity onPress={() => fetchConfig()}>
            <Text style={styles.linkText}>Leer del Robot</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Sugerir escaneo antes de borrar</Text>
            <Text style={styles.subText}>
              Pregunta si deseas tomar foto de la pizarra antes de iniciar el borrado.
            </Text>
          </View>
          <Switch
            value={askScanBeforeErase}
            onValueChange={setAskScanBeforeErase}
            trackColor={{ false: Colors.border, true: Colors.primaryDark }}
            thumbColor="#fff"
          />
        </View>

        <View style={styles.grid2}>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Ancho X (mm)</Text>
            <TextInput
              value={widthMm}
              onChangeText={setWidthMm}
              keyboardType="numeric"
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Alto Y (mm)</Text>
            <TextInput
              value={heightMm}
              onChangeText={setHeightMm}
              keyboardType="numeric"
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Pasos / mm</Text>
            <TextInput
              value={stepsPerMm}
              onChangeText={setStepsPerMm}
              keyboardType="numeric"
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Paso Zigzag (mm)</Text>
            <TextInput
              value={eraseStepMm}
              onChangeText={setEraseStepMm}
              keyboardType="numeric"
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Vel. máx (mm/s)</Text>
            <TextInput
              value={maxSpeedMmS}
              onChangeText={setMaxSpeedMmS}
              keyboardType="numeric"
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Acel. (mm/s²)</Text>
            <TextInput
              value={accelMmS2}
              onChangeText={setAccelMmS2}
              keyboardType="numeric"
              style={styles.input}
            />
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Corriente Drivers TMC5160 (mA)</Text>
          <TextInput
            value={currentMa}
            onChangeText={setCurrentMa}
            keyboardType="numeric"
            style={styles.input}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.label}>Invertir Eje X</Text>
          <Switch value={invertX} onValueChange={setInvertX} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.label}>Invertir Eje Y</Text>
          <Switch value={invertY} onValueChange={setInvertY} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.label}>Límites por Software (después de Homing)</Text>
          <Switch value={softLimits} onValueChange={setSoftLimits} />
        </View>

        <TouchableOpacity
          disabled={saving}
          onPress={handleSaveMechanics}
          style={styles.accentBtn}
        >
          <Text style={styles.accentBtnText}>Guardar Calibración en Robot</Text>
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
  cardTitle: { color: Colors.text, fontSize: 15, fontWeight: '700' },
  label: { color: Colors.text, fontSize: 13, fontWeight: '600' },
  subText: { color: Colors.textMuted, fontSize: 12, lineHeight: 17 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  input: {
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    color: Colors.text,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  rowGap: { flexDirection: 'row', gap: 8 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  chipBtn: {
    flex: 1,
    backgroundColor: Colors.surfaceAlt,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 8,
    alignItems: 'center',
  },
  chipText: { color: Colors.primary, fontSize: 12, fontWeight: '700' },
  primaryBtn: {
    flex: 1,
    backgroundColor: Colors.primaryDark,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtn: {
    backgroundColor: Colors.surfaceAlt,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  btnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  accentBtn: {
    backgroundColor: Colors.accent,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
  },
  accentBtnText: { color: '#052E16', fontSize: 13, fontWeight: '800' },
  okText: { color: Colors.accent, fontSize: 12, fontWeight: '600' },
  errText: { color: Colors.danger, fontSize: 12 },
  linkText: { color: Colors.primary, fontSize: 12, fontWeight: '700' },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  field: { width: '48%', gap: 4 },
  fieldLabel: { color: Colors.textMuted, fontSize: 11, fontWeight: '600' },
});
