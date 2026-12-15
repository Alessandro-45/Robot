import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { Colors } from '../theme/colors';

export type ScanFilterMode = 'clean' | 'bw' | 'original';

interface WhiteboardProcessorModalProps {
  visible: boolean;
  imageBase64: string | null;
  onCancel: () => void;
  onSave: (
    processedBase64: string,
    filterMode: ScanFilterMode,
    width: number,
    height: number,
  ) => void;
}

const buildProcessorHtml = (base64Img: string): string => `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>
  * { box-sizing: border-box; user-select: none; -webkit-user-select: none; }
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    background: #0B1220; color: #F1F5F9;
    font-family: -apple-system, BlinkMacSystemFont, sans-serif;
    overflow: hidden;
    display: flex; flex-direction: column;
  }
  #stageWrap {
    flex: 1; position: relative; display: flex;
    align-items: center; justify-content: center;
    padding: 10px;
  }
  canvas {
    max-width: 100%; max-height: 100%;
    border-radius: 8px;
    touch-action: none;
    box-shadow: 0 4px 18px rgba(0,0,0,0.45);
  }
  #hint {
    text-align: center; font-size: 12px; color: #94A3B8;
    padding: 4px 10px 8px;
  }
</style>
</head>
<body>
  <div id="stageWrap">
    <canvas id="c"></canvas>
  </div>
  <div id="hint">Arrastra las 4 esquinas azules al borde de la pizarra</div>
<script>
(function(){
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const hint = document.getElementById('hint');
  const img = new Image();
  let mode = 'crop'; // 'crop' | 'preview'
  let filterMode = 'clean';
  let strength = 1.15;
  let pts = [
    { x: 0.06, y: 0.08 },
    { x: 0.94, y: 0.08 },
    { x: 0.94, y: 0.92 },
    { x: 0.06, y: 0.92 }
  ];
  let activePt = -1;
  let processedCanvas = null;

  function drawCropView() {
    if (!img.width) return;
    canvas.width = img.width;
    canvas.height = img.height;
    ctx.drawImage(img, 0, 0);

    // Sombreado fuera del poligono
    ctx.save();
    ctx.fillStyle = 'rgba(11, 18, 32, 0.52)';
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.moveTo(pts[0].x * canvas.width, pts[0].y * canvas.height);
    for (let i = 3; i >= 0; i--) {
      ctx.lineTo(pts[i].x * canvas.width, pts[i].y * canvas.height);
    }
    ctx.closePath();
    ctx.fill('evenodd');
    ctx.restore();

    // Lineas del recuadro
    ctx.save();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = Math.max(3, canvas.width * 0.005);
    ctx.beginPath();
    ctx.moveTo(pts[0].x * canvas.width, pts[0].y * canvas.height);
    for (let i = 1; i < 4; i++) {
      ctx.lineTo(pts[i].x * canvas.width, pts[i].y * canvas.height);
    }
    ctx.closePath();
    ctx.stroke();

    // Manejadores de esquinas
    const r = Math.max(16, canvas.width * 0.028);
    pts.forEach((p, idx) => {
      const cx = p.x * canvas.width;
      const cy = p.y * canvas.height;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = idx === activePt ? '#22C55E' : '#38BDF8';
      ctx.fill();
      ctx.lineWidth = Math.max(3, r * 0.22);
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
    });
    ctx.restore();
  }

  // Resuelve sistema lineal Ax = b (8x8) para homografia proyectiva
  function solveLinear8(A, b) {
    const n = 8;
    for (let i = 0; i < n; i++) {
      let maxRow = i;
      for (let k = i + 1; k < n; k++) {
        if (Math.abs(A[k][i]) > Math.abs(A[maxRow][i])) maxRow = k;
      }
      [A[i], A[maxRow]] = [A[maxRow], A[i]];
      [b[i], b[maxRow]] = [b[maxRow], b[i]];
      const piv = A[i][i] || 1e-9;
      for (let k = i + 1; k < n; k++) {
        const f = A[k][i] / piv;
        b[k] -= f * b[i];
        for (let j = i; j < n; j++) A[k][j] -= f * A[i][j];
      }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let sum = b[i];
      for (let j = i + 1; j < n; j++) sum -= A[i][j] * x[j];
      x[i] = sum / (A[i][i] || 1e-9);
    }
    return x;
  }

  // Homografia inversa: dest(u,v) -> src(x,y)
  function computeHomography(srcPts, dstW, dstH) {
    const dstPts = [
      { x: 0, y: 0 },
      { x: dstW, y: 0 },
      { x: dstW, y: dstH },
      { x: 0, y: dstH }
    ];
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const u = dstPts[i].x, v = dstPts[i].y;
      const x = srcPts[i].x, y = srcPts[i].y;
      A.push([u, v, 1, 0, 0, 0, -x * u, -x * v]);
      b.push(x);
      A.push([0, 0, 0, u, v, 1, -y * u, -y * v]);
      b.push(y);
    }
    const h = solveLinear8(A, b);
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }

  function buildWarpedAndFiltered() {
    const srcPts = pts.map(p => ({ x: p.x * img.width, y: p.y * img.height }));
    const topW = Math.hypot(srcPts[1].x - srcPts[0].x, srcPts[1].y - srcPts[0].y);
    const botW = Math.hypot(srcPts[2].x - srcPts[3].x, srcPts[2].y - srcPts[3].y);
    const leftH = Math.hypot(srcPts[3].x - srcPts[0].x, srcPts[3].y - srcPts[0].y);
    const rightH = Math.hypot(srcPts[2].x - srcPts[1].x, srcPts[2].y - srcPts[1].y);

    let dstW = Math.round(Math.max(topW, botW));
    let dstH = Math.round(Math.max(leftH, rightH));
    const maxDim = 1600;
    if (dstW > maxDim || dstH > maxDim) {
      const s = maxDim / Math.max(dstW, dstH);
      dstW = Math.round(dstW * s);
      dstH = Math.round(dstH * s);
    }
    dstW = Math.max(200, dstW);
    dstH = Math.max(150, dstH);

    // Fuente en memoria
    const srcC = document.createElement('canvas');
    srcC.width = img.width;
    srcC.height = img.height;
    const srcCtx = srcC.getContext('2d');
    srcCtx.drawImage(img, 0, 0);
    const srcData = srcCtx.getImageData(0, 0, img.width, img.height).data;
    const sw = img.width, sh = img.height;

    const H = computeHomography(srcPts, dstW, dstH);
    const outC = document.createElement('canvas');
    outC.width = dstW;
    outC.height = dstH;
    const outCtx = outC.getContext('2d');
    const outImg = outCtx.createImageData(dstW, dstH);
    const out = outImg.data;

    for (let v = 0; v < dstH; v++) {
      for (let u = 0; u < dstW; u++) {
        const denom = H[6] * u + H[7] * v + H[8];
        const sx = (H[0] * u + H[1] * v + H[2]) / denom;
        const sy = (H[3] * u + H[4] * v + H[5]) / denom;
        const x0 = Math.max(0, Math.min(sw - 2, Math.floor(sx)));
        const y0 = Math.max(0, Math.min(sh - 2, Math.floor(sy)));
        const fx = sx - x0;
        const fy = sy - y0;

        const i00 = (y0 * sw + x0) * 4;
        const i10 = (y0 * sw + x0 + 1) * 4;
        const i01 = ((y0 + 1) * sw + x0) * 4;
        const i11 = ((y0 + 1) * sw + x0 + 1) * 4;

        const di = (v * dstW + u) * 4;
        for (let ch = 0; ch < 3; ch++) {
          const val =
            srcData[i00 + ch] * (1 - fx) * (1 - fy) +
            srcData[i10 + ch] * fx * (1 - fy) +
            srcData[i01 + ch] * (1 - fx) * fy +
            srcData[i11 + ch] * fx * fy;
          out[di + ch] = val;
        }
        out[di + 3] = 255;
      }
    }

    if (filterMode !== 'original') {
      // Estimacion rapida de iluminacion de fondo (submuestreo + difuminado)
      const bgW = Math.max(32, Math.round(dstW / 18));
      const bgH = Math.max(24, Math.round(dstH / 18));
      const smallC = document.createElement('canvas');
      smallC.width = bgW;
      smallC.height = bgH;
      const smallCtx = smallC.getContext('2d');
      outCtx.putImageData(outImg, 0, 0);
      smallCtx.filter = 'blur(3px)';
      smallCtx.drawImage(outC, 0, 0, bgW, bgH);

      const bgUpC = document.createElement('canvas');
      bgUpC.width = dstW;
      bgUpC.height = dstH;
      const bgUpCtx = bgUpC.getContext('2d');
      bgUpCtx.drawImage(smallC, 0, 0, dstW, dstH);
      const bg = bgUpCtx.getImageData(0, 0, dstW, dstH).data;

      for (let i = 0; i < out.length; i += 4) {
        const bgR = Math.max(40, bg[i]);
        const bgG = Math.max(40, bg[i + 1]);
        const bgB = Math.max(40, bg[i + 2]);

        // Normalizar por el fondo local para eliminar sombras del acrilico
        let r = (out[i] / bgR) * 255;
        let g = (out[i + 1] / bgG) * 255;
        let b = (out[i + 2] / bgB) * 255;

        if (filterMode === 'clean') {
          // Realza trazos de marcador y lleva fondo gris claro a blanco puro
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const whiteGate = 224 - (strength - 1) * 30;
          if (lum > whiteGate && Math.max(r, g, b) - Math.min(r, g, b) < 28) {
            r = g = b = 255;
          } else {
            const gain = 1.25 * strength;
            r = Math.max(0, Math.min(255, 255 - (255 - r) * gain));
            g = Math.max(0, Math.min(255, 255 - (255 - g) * gain));
            b = Math.max(0, Math.min(255, 255 - (255 - b) * gain));
          }
          out[i] = r; out[i + 1] = g; out[i + 2] = b;
        } else if (filterMode === 'bw') {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const thresh = 205 - (strength - 1) * 35;
          const bwVal = lum < thresh ? Math.max(0, (lum / thresh) * 90) : 255;
          out[i] = out[i + 1] = out[i + 2] = bwVal;
        }
      }
    }

    outCtx.putImageData(outImg, 0, 0);
    processedCanvas = outC;
    canvas.width = dstW;
    canvas.height = dstH;
    ctx.drawImage(outC, 0, 0);
  }

  function getNormPos(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0.01, Math.min(0.99, (clientX - rect.left) / rect.width)),
      y: Math.max(0.01, Math.min(0.99, (clientY - rect.top) / rect.height))
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'crop') return;
    const p = getNormPos(e.clientX, e.clientY);
    let best = -1, bestD = 0.14;
    pts.forEach((pt, idx) => {
      const d = Math.hypot(pt.x - p.x, pt.y - p.y);
      if (d < bestD) { bestD = d; best = idx; }
    });
    activePt = best;
    if (activePt >= 0) {
      canvas.setPointerCapture(e.pointerId);
      drawCropView();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (mode !== 'crop' || activePt < 0) return;
    pts[activePt] = getNormPos(e.clientX, e.clientY);
    drawCropView();
  });

  canvas.addEventListener('pointerup', () => {
    activePt = -1;
    if (mode === 'crop') drawCropView();
  });

  window.setProcessorAction = function(action, param) {
    if (action === 'mode') {
      mode = param;
      if (mode === 'crop') {
        hint.textContent = 'Arrastra las 4 esquinas azules al borde de la pizarra';
        drawCropView();
      } else {
        hint.textContent = 'Vista previa mejorada de pizarra';
        buildWarpedAndFiltered();
      }
    } else if (action === 'filter') {
      filterMode = param;
      mode = 'preview';
      hint.textContent = 'Vista previa mejorada de pizarra';
      buildWarpedAndFiltered();
    } else if (action === 'strength') {
      strength = Number(param) || 1.15;
      if (mode === 'preview') buildWarpedAndFiltered();
    } else if (action === 'reset') {
      pts = [
        { x: 0.04, y: 0.04 },
        { x: 0.96, y: 0.04 },
        { x: 0.96, y: 0.96 },
        { x: 0.04, y: 0.96 }
      ];
      mode = 'crop';
      hint.textContent = 'Arrastra las 4 esquinas azules al borde de la pizarra';
      drawCropView();
    } else if (action === 'export') {
      buildWarpedAndFiltered();
      const dataUrl = processedCanvas.toDataURL('image/jpeg', 0.9);
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'exported',
        base64: dataUrl,
        filterMode: filterMode,
        width: processedCanvas.width,
        height: processedCanvas.height
      }));
    }
  };

  img.onload = function() {
    drawCropView();
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ready' }));
  };
  img.src = 'data:image/jpeg;base64,${base64Img}';
})();
</script>
</body>
</html>`;

export const WhiteboardProcessorModal: React.FC<WhiteboardProcessorModalProps> = ({
  visible,
  imageBase64,
  onCancel,
  onSave,
}) => {
  const webRef = useRef<WebView<object> | null>(null);
  const [step, setStep] = useState<'crop' | 'preview'>('crop');
  const [filterMode, setFilterMode] = useState<ScanFilterMode>('clean');
  const [strength, setStrength] = useState<number>(1.15);
  const [busy, setBusy] = useState<boolean>(false);

  const html = useMemo(() => {
    if (!imageBase64) return '';
    return buildProcessorHtml(imageBase64);
  }, [imageBase64]);

  const runAction = (action: string, param = '') => {
    webRef.current?.injectJavaScript(
      `window.setProcessorAction(${JSON.stringify(action)}, ${JSON.stringify(param)}); true;`,
    );
  };

  const handleMessage = (ev: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(ev.nativeEvent.data);
      if (msg.type === 'ready') {
        setStep('crop');
        setFilterMode('clean');
        setStrength(1.15);
        setBusy(false);
      } else if (msg.type === 'exported') {
        setBusy(false);
        onSave(msg.base64, msg.filterMode, msg.width, msg.height);
      }
    } catch {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <View style={styles.container}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={onCancel} style={styles.topBtn}>
            <Text style={styles.topBtnText}>Cancelar</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Escáner de Pizarra</Text>
          {step === 'crop' ? (
            <TouchableOpacity
              onPress={() => {
                setStep('preview');
                runAction('filter', filterMode);
              }}
              style={[styles.topBtn, styles.topBtnPrimary]}
            >
              <Text style={styles.topBtnPrimaryText}>Aplicar Filtro →</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              disabled={busy}
              onPress={() => {
                setBusy(true);
                runAction('export');
              }}
              style={[styles.topBtn, styles.topBtnSave]}
            >
              {busy ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.topBtnPrimaryText}>Guardar ✓</Text>
              )}
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.webWrap}>
          {imageBase64 ? (
            <WebView<object>
              ref={webRef}
              originWhitelist={['*']}
              source={{ html }}
              onMessage={handleMessage}
              style={styles.web}
              scrollEnabled={false}
            />
          ) : null}
        </View>

        {step === 'crop' ? (
          <View style={styles.controlsBar}>
            <TouchableOpacity
              onPress={() => runAction('reset')}
              style={styles.secondaryBtn}
            >
              <Text style={styles.secondaryBtnText}>Restablecer esquinas</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setStep('preview');
                runAction('filter', filterMode);
              }}
              style={styles.primaryWideBtn}
            >
              <Text style={styles.primaryWideText}>Recortar y Mejorar Pizarra</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.filterPanel}>
            <View style={styles.filterRow}>
              {(
                [
                  { id: 'clean', label: 'Pizarra Limpia' },
                  { id: 'bw', label: 'Alto Contraste B/N' },
                  { id: 'original', label: 'Original' },
                ] as const
              ).map((item) => {
                const active = filterMode === item.id;
                return (
                  <TouchableOpacity
                    key={item.id}
                    onPress={() => {
                      setFilterMode(item.id);
                      runAction('filter', item.id);
                    }}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        active && styles.filterChipTextActive,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.bottomActionsRow}>
              <TouchableOpacity
                onPress={() => {
                  setStep('crop');
                  runAction('mode', 'crop');
                }}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>← Ajustar esquinas</Text>
              </TouchableOpacity>

              <View style={styles.strengthRow}>
                {[
                  { label: 'Suave', val: 0.95 },
                  { label: 'Medio', val: 1.15 },
                  { label: 'Fuerte', val: 1.45 },
                ].map((opt) => (
                  <TouchableOpacity
                    key={opt.label}
                    onPress={() => {
                      setStrength(opt.val);
                      runAction('strength', String(opt.val));
                    }}
                    style={[
                      styles.strengthChip,
                      Math.abs(strength - opt.val) < 0.05 && styles.strengthChipActive,
                    ]}
                  >
                    <Text style={styles.strengthText}>{opt.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 44,
    paddingBottom: 10,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  title: { color: Colors.text, fontSize: 16, fontWeight: '700' },
  topBtn: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 },
  topBtnText: { color: Colors.textMuted, fontSize: 14, fontWeight: '600' },
  topBtnPrimary: { backgroundColor: Colors.primaryDark },
  topBtnSave: { backgroundColor: Colors.accent, minWidth: 86, alignItems: 'center' },
  topBtnPrimaryText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  webWrap: { flex: 1, backgroundColor: Colors.bg },
  web: { flex: 1, backgroundColor: Colors.bg },
  controlsBar: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  secondaryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: Colors.surfaceAlt,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  secondaryBtnText: { color: Colors.text, fontSize: 12, fontWeight: '600' },
  primaryWideBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: Colors.primaryDark,
    alignItems: 'center',
  },
  primaryWideText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  filterPanel: {
    padding: 12,
    gap: 10,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  filterRow: { flexDirection: 'row', gap: 8 },
  filterChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bg,
    alignItems: 'center',
  },
  filterChipActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.surfaceAlt,
  },
  filterChipText: { color: Colors.textMuted, fontSize: 12, fontWeight: '600' },
  filterChipTextActive: { color: Colors.primary },
  bottomActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  strengthRow: { flexDirection: 'row', gap: 6 },
  strengthChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  strengthChipActive: { borderColor: Colors.accent, backgroundColor: Colors.surfaceAlt },
  strengthText: { color: Colors.text, fontSize: 11, fontWeight: '600' },
});
