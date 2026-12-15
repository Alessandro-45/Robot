import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Colors } from '../theme/colors';
import { useRobot } from '../services/RobotContext';
import { useScannerStorage } from '../services/ScannerStorageContext';
import {
  ScanFilterMode,
  WhiteboardProcessorModal,
} from '../components/WhiteboardProcessorModal';
import { ScannedPage } from '../types/robot';

export const ScannerDriveScreen: React.FC<{ onGoToMap: () => void }> = ({
  onGoToMap,
}) => {
  const { pendingEraseZone, setPendingEraseZone, sendErase, config } = useRobot();
  const {
    sessions,
    activeSession,
    setActiveSessionId,
    createSession,
    deleteSession,
    addPageToSession,
    removePageFromSession,
    exportAndSharePdf,
    shareSingleImage,
  } = useScannerStorage();

  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [capturing, setCapturing] = useState(false);

  const [rawBase64, setRawBase64] = useState<string | null>(null);
  const [processorVisible, setProcessorVisible] = useState(false);
  const [previewPage, setPreviewPage] = useState<ScannedPage | null>(null);
  const [exporting, setExporting] = useState(false);

  const [newClassModal, setNewClassModal] = useState(false);
  const [subjectInput, setSubjectInput] = useState('');
  const [topicInput, setTopicInput] = useState('');

  const prepareForProcessor = async (uri: string) => {
    const result = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 1400 } }],
      {
        compress: 0.85,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      },
    );
    if (!result.base64) {
      throw new Error('No se pudo leer la imagen capturada.');
    }
    setRawBase64(result.base64);
    setProcessorVisible(true);
  };

  const openCamera = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        Alert.alert(
          'Permiso de cámara requerido',
          'Habilita el acceso a la cámara en los ajustes del teléfono para escanear pizarras.',
        );
        return;
      }
    }
    setTorchOn(false);
    setCameraOpen(true);
  };

  const handleCapturePhoto = async () => {
    if (!cameraRef.current || capturing) return;
    try {
      setCapturing(true);
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.9,
      });
      setCameraOpen(false);
      await prepareForProcessor(photo.uri);
    } catch (err) {
      Alert.alert(
        'Error de cámara',
        err instanceof Error ? err.message : 'No se pudo tomar la foto.',
      );
    } finally {
      setCapturing(false);
    }
  };

  const handlePickFromGallery = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.9,
      });
      if (res.canceled || !res.assets?.[0]?.uri) return;
      await prepareForProcessor(res.assets[0].uri);
    } catch (err) {
      Alert.alert(
        'Error al importar',
        err instanceof Error ? err.message : 'No se pudo abrir la galería.',
      );
    }
  };

  const handleSaveProcessed = async (
    processedBase64: string,
    filterMode: ScanFilterMode,
    width: number,
    height: number,
  ) => {
    try {
      let targetSession = activeSession;
      if (!targetSession) {
        targetSession = await createSession('Clase General', 'Pizarras escaneadas');
      }
      await addPageToSession(
        targetSession.id,
        processedBase64,
        filterMode,
        width,
        height,
      );
      setProcessorVisible(false);
      setRawBase64(null);
    } catch (err) {
      Alert.alert(
        'Error al guardar',
        err instanceof Error ? err.message : 'No se pudo guardar el escaneo.',
      );
    }
  };

  const handleSharePdfDrive = async () => {
    if (!activeSession || activeSession.pages.length === 0) {
      Alert.alert(
        'Sin pizarras',
        'Escanea al menos una pizarra en esta clase antes de generar el PDF.',
      );
      return;
    }
    try {
      setExporting(true);
      await exportAndSharePdf(activeSession.id);
    } catch (err) {
      Alert.alert(
        'Error al exportar PDF',
        err instanceof Error ? err.message : 'No se pudo generar el PDF.',
      );
    } finally {
      setExporting(false);
    }
  };

  const handleCreateSession = async () => {
    await createSession(
      subjectInput.trim() || 'Nueva Materia',
      topicInput.trim() || 'Apuntes de pizarra',
    );
    setSubjectInput('');
    setTopicInput('');
    setNewClassModal(false);
  };

  const handleRunPendingErase = () => {
    if (!pendingEraseZone) return;
    const z = pendingEraseZone;
    setPendingEraseZone(null);
    sendErase(z, config.eraseStepMm);
    onGoToMap();
  };

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Banner si venimos desde el flujo "Escanear antes de borrar" */}
        {pendingEraseZone && (
          <View style={styles.pendingBanner}>
            <Text style={styles.pendingText}>
              Borrado en espera: escanea la pizarra, guárdala y luego inicia el borrado.
            </Text>
            <View style={styles.pendingBtns}>
              <TouchableOpacity
                onPress={handleRunPendingErase}
                style={styles.pendingGoBtn}
              >
                <Text style={styles.pendingBtnText}>Iniciar Borrado Ahora</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setPendingEraseZone(null)}
                style={styles.pendingCancelBtn}
              >
                <Text style={styles.pendingBtnText}>Descartar</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Acciones de captura */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Escáner de Pizarra Acrílica</Text>
          <Text style={styles.helperText}>
            Captura la pizarra, ajusta las 4 esquinas para enderezar la perspectiva y
            elimina reflejos y sombras antes de compartir.
          </Text>
          <View style={styles.captureRow}>
            <TouchableOpacity onPress={openCamera} style={styles.cameraBtn}>
              <Text style={styles.cameraBtnText}>Abrir Cámara</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handlePickFromGallery} style={styles.galleryBtn}>
              <Text style={styles.galleryBtnText}>Desde Galería</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Sesion de clase activa */}
        <View style={styles.card}>
          <View style={styles.sessionHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>
                {activeSession ? activeSession.subject : 'Sin clase activa'}
              </Text>
              {activeSession && (
                <Text style={styles.sessionSubtitle}>
                  {activeSession.topic} · {activeSession.pages.length}{' '}
                  {activeSession.pages.length === 1 ? 'pizarra' : 'pizarras'}
                </Text>
              )}
            </View>
            <TouchableOpacity
              onPress={() => setNewClassModal(true)}
              style={styles.newClassBtn}
            >
              <Text style={styles.newClassBtnText}>+ Nueva Clase</Text>
            </TouchableOpacity>
          </View>

          {/* Selector horizontal de clases */}
          {sessions.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.sessionChips}>
                {sessions.map((s) => {
                  const active = s.id === activeSession?.id;
                  return (
                    <TouchableOpacity
                      key={s.id}
                      onPress={() => setActiveSessionId(s.id)}
                      onLongPress={() => {
                        Alert.alert(
                          'Eliminar clase',
                          `¿Eliminar "${s.subject}" y sus ${s.pages.length} pizarras?`,
                          [
                            { text: 'Cancelar', style: 'cancel' },
                            {
                              text: 'Eliminar',
                              style: 'destructive',
                              onPress: () => deleteSession(s.id),
                            },
                          ],
                        );
                      }}
                      style={[
                        styles.sessionChip,
                        active && styles.sessionChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.sessionChipText,
                          active && styles.sessionChipTextActive,
                        ]}
                      >
                        {s.subject} ({s.pages.length})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          )}

          {/* Lista de pizarras de la clase */}
          {activeSession && activeSession.pages.length > 0 ? (
            <View style={styles.pagesGrid}>
              {activeSession.pages.map((page, index) => (
                <TouchableOpacity
                  key={page.id}
                  onPress={() => setPreviewPage(page)}
                  style={styles.pageCard}
                  activeOpacity={0.85}
                >
                  <Image
                    source={{ uri: page.uri }}
                    style={styles.pageThumb}
                    resizeMode="contain"
                  />
                  <View style={styles.pageMetaRow}>
                    <Text style={styles.pageLabel}>
                      Pizarra {index + 1} (
                      {page.filterMode === 'clean'
                        ? 'Limpia'
                        : page.filterMode === 'bw'
                          ? 'B/N'
                          : 'Orig.'}
                      )
                    </Text>
                    <TouchableOpacity
                      onPress={() => removePageFromSession(activeSession.id, page.id)}
                    >
                      <Text style={styles.deleteLink}>Quitar</Text>
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                Aún no hay pizarras en esta clase. Usa "Abrir Cámara" para digitalizar la
                primera pizarra.
              </Text>
            </View>
          )}

          {/* Boton principal para compartir a Google Drive */}
          <TouchableOpacity
            disabled={exporting || !activeSession || activeSession.pages.length === 0}
            onPress={handleSharePdfDrive}
            style={[
              styles.driveBtn,
              (!activeSession || activeSession.pages.length === 0) && styles.disabledBtn,
            ]}
          >
            {exporting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.driveBtnText}>
                Exportar PDF y Compartir en Google Drive
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Modal Camara integrada */}
      <Modal
        visible={cameraOpen}
        animationType="slide"
        onRequestClose={() => setCameraOpen(false)}
      >
        <View style={styles.camRoot}>
          <CameraView
            ref={cameraRef}
            style={styles.camView}
            facing="back"
            enableTorch={torchOn}
          >
            <View style={styles.camOverlay}>
              <View style={styles.camTopBar}>
                <TouchableOpacity
                  onPress={() => setCameraOpen(false)}
                  style={styles.camPillBtn}
                >
                  <Text style={styles.camPillText}>Cerrar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setTorchOn((v) => !v)}
                  style={[styles.camPillBtn, torchOn && styles.camPillActive]}
                >
                  <Text style={styles.camPillText}>
                    {torchOn ? 'Linterna ON' : 'Linterna OFF'}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Guia visual 17:7 de encuadre */}
              <View style={styles.guideContainer}>
                <View style={styles.guideFrame}>
                  <Text style={styles.guideHint}>
                    Encuadra la pizarra dentro del rectángulo
                  </Text>
                </View>
              </View>

              <View style={styles.camBottomBar}>
                <TouchableOpacity
                  disabled={capturing}
                  onPress={handleCapturePhoto}
                  style={styles.shutterOuter}
                >
                  <View style={styles.shutterInner} />
                </TouchableOpacity>
              </View>
            </View>
          </CameraView>
        </View>
      </Modal>

      {/* Modal Procesador de Perspectiva y Filtros */}
      <WhiteboardProcessorModal
        visible={processorVisible}
        imageBase64={rawBase64}
        onCancel={() => {
          setProcessorVisible(false);
          setRawBase64(null);
        }}
        onSave={handleSaveProcessed}
      />

      {/* Modal Vista previa de pizarra guardada */}
      <Modal
        visible={previewPage !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewPage(null)}
      >
        <View style={styles.previewOverlay}>
          {previewPage && (
            <View style={styles.previewBox}>
              <Image
                source={{ uri: previewPage.uri }}
                style={styles.previewImage}
                resizeMode="contain"
              />
              <View style={styles.previewActions}>
                <TouchableOpacity
                  onPress={() => {
                    shareSingleImage(previewPage.uri).catch(() => {});
                  }}
                  style={styles.cameraBtn}
                >
                  <Text style={styles.cameraBtnText}>Compartir Imagen (Drive)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setPreviewPage(null)}
                  style={styles.galleryBtn}
                >
                  <Text style={styles.galleryBtnText}>Cerrar</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </Modal>

      {/* Modal Nueva Clase */}
      <Modal
        visible={newClassModal}
        transparent
        animationType="fade"
        onRequestClose={() => setNewClassModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.cardTitle}>Nueva Sesión de Clase</Text>
            <TextInput
              value={subjectInput}
              onChangeText={setSubjectInput}
              placeholder="Materia (ej. Física III, Robótica)"
              placeholderTextColor={Colors.textMuted}
              style={styles.input}
            />
            <TextInput
              value={topicInput}
              onChangeText={setTopicInput}
              placeholder="Tema de la clase (ej. Ecuaciones de Maxwell)"
              placeholderTextColor={Colors.textMuted}
              style={styles.input}
            />
            <View style={styles.captureRow}>
              <TouchableOpacity
                onPress={() => setNewClassModal(false)}
                style={styles.galleryBtn}
              >
                <Text style={styles.galleryBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleCreateSession} style={styles.cameraBtn}>
                <Text style={styles.cameraBtnText}>Crear Clase</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  scroll: { flex: 1 },
  content: { padding: 12, gap: 12, paddingBottom: 24 },
  pendingBanner: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.warning,
    padding: 12,
    gap: 8,
  },
  pendingText: { color: Colors.text, fontSize: 12, fontWeight: '600' },
  pendingBtns: { flexDirection: 'row', gap: 8 },
  pendingGoBtn: {
    flex: 1,
    backgroundColor: '#7E22CE',
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: 'center',
  },
  pendingCancelBtn: {
    backgroundColor: Colors.surfaceAlt,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    alignItems: 'center',
  },
  pendingBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    gap: 10,
  },
  cardTitle: { color: Colors.text, fontSize: 15, fontWeight: '700' },
  helperText: { color: Colors.textMuted, fontSize: 12, lineHeight: 17 },
  captureRow: { flexDirection: 'row', gap: 8 },
  cameraBtn: {
    flex: 1,
    backgroundColor: Colors.primaryDark,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cameraBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  galleryBtn: {
    flex: 1,
    backgroundColor: Colors.surfaceAlt,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 12,
    alignItems: 'center',
  },
  galleryBtnText: { color: Colors.text, fontSize: 13, fontWeight: '700' },
  sessionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sessionSubtitle: { color: Colors.textMuted, fontSize: 12, marginTop: 2 },
  newClassBtn: {
    backgroundColor: Colors.surfaceAlt,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  newClassBtnText: { color: Colors.primary, fontSize: 12, fontWeight: '700' },
  sessionChips: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  sessionChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bg,
  },
  sessionChipActive: { borderColor: Colors.primary, backgroundColor: Colors.surfaceAlt },
  sessionChipText: { color: Colors.textMuted, fontSize: 12, fontWeight: '600' },
  sessionChipTextActive: { color: Colors.primary },
  pagesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pageCard: {
    width: '48%',
    backgroundColor: Colors.bg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 6,
    gap: 6,
  },
  pageThumb: {
    width: '100%',
    height: 110,
    backgroundColor: '#FFFFFF',
    borderRadius: 6,
  },
  pageMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pageLabel: { color: Colors.text, fontSize: 11, fontWeight: '600' },
  deleteLink: { color: Colors.danger, fontSize: 11, fontWeight: '700' },
  emptyBox: {
    padding: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.border,
    backgroundColor: Colors.bg,
  },
  emptyText: { color: Colors.textMuted, fontSize: 12, textAlign: 'center' },
  driveBtn: {
    backgroundColor: Colors.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  driveBtnText: { color: '#052E16', fontSize: 14, fontWeight: '800' },
  disabledBtn: { opacity: 0.4 },
  camRoot: { flex: 1, backgroundColor: '#000' },
  camView: { flex: 1 },
  camOverlay: {
    flex: 1,
    justifyContent: 'space-between',
    paddingTop: 46,
    paddingBottom: 30,
    paddingHorizontal: 16,
  },
  camTopBar: { flexDirection: 'row', justifyContent: 'space-between' },
  camPillBtn: {
    backgroundColor: 'rgba(11, 18, 32, 0.78)',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  camPillActive: { borderColor: Colors.warning },
  camPillText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  guideContainer: { alignItems: 'center', justifyContent: 'center', flex: 1 },
  guideFrame: {
    width: '94%',
    aspectRatio: 17 / 9,
    borderWidth: 2,
    borderColor: 'rgba(56, 189, 248, 0.85)',
    borderRadius: 10,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 8,
    backgroundColor: 'rgba(56, 189, 248, 0.05)',
  },
  guideHint: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  camBottomBar: { alignItems: 'center' },
  shutterOuter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 4,
    borderColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#fff',
  },
  previewOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.88)',
    justifyContent: 'center',
    padding: 16,
  },
  previewBox: { gap: 12 },
  previewImage: { width: '100%', height: 420, backgroundColor: '#fff', borderRadius: 10 },
  previewActions: { flexDirection: 'row', gap: 10 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 12,
  },
  input: {
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    color: Colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
});
