import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Colors } from './src/theme/colors';
import { RobotProvider } from './src/services/RobotContext';
import { ScannerStorageProvider } from './src/services/ScannerStorageContext';
import { TopStatusBar } from './src/components/TopStatusBar';
import { ControlScreen } from './src/screens/ControlScreen';
import { BoardMapScreen } from './src/screens/BoardMapScreen';
import { ScannerDriveScreen } from './src/screens/ScannerDriveScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { AppTab } from './src/types/robot';

const TABS: { id: AppTab; label: string; short: string }[] = [
  { id: 'control', label: 'Joystick', short: 'Control' },
  { id: 'map', label: 'Mapa / Borrar', short: 'Pizarra' },
  { id: 'scanner', label: 'Escáner / Drive', short: 'Escáner' },
  { id: 'settings', label: 'Conexión', short: 'Ajustes' },
];

const MainShell: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AppTab>('control');

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <TopStatusBar onPressConnection={() => setActiveTab('settings')} />

      <View style={styles.body}>
        {activeTab === 'control' && <ControlScreen />}
        {activeTab === 'map' && (
          <BoardMapScreen onOpenScanner={() => setActiveTab('scanner')} />
        )}
        {activeTab === 'scanner' && (
          <ScannerDriveScreen onGoToMap={() => setActiveTab('map')} />
        )}
        {activeTab === 'settings' && <SettingsScreen />}
      </View>

      <View style={styles.tabBar}>
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <TouchableOpacity
              key={tab.id}
              onPress={() => setActiveTab(tab.id)}
              activeOpacity={0.8}
              style={[styles.tabItem, active && styles.tabItemActive]}
            >
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                {tab.short}
              </Text>
              <Text style={[styles.tabSub, active && styles.tabSubActive]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <RobotProvider>
        <ScannerStorageProvider>
          <MainShell />
        </ScannerStorageProvider>
      </RobotProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.surface,
  },
  body: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingHorizontal: 6,
    paddingVertical: 6,
    gap: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 10,
  },
  tabItemActive: {
    backgroundColor: Colors.surfaceAlt,
    borderWidth: 1,
    borderColor: Colors.primaryDark,
  },
  tabLabel: {
    color: Colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
  },
  tabLabelActive: {
    color: Colors.primary,
  },
  tabSub: {
    color: Colors.textMuted,
    fontSize: 9,
  },
  tabSubActive: {
    color: Colors.text,
  },
});
