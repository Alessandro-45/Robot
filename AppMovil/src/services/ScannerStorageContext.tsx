import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { ClassSession, ScannedPage } from '../types/robot';

const SESSIONS_KEY = '@pizarra_sessions_v1';
const ACTIVE_SESSION_KEY = '@pizarra_active_session_v1';

const getScansDir = (): string => {
  const base = FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? '';
  return `${base}pizarra_scans/`;
};

const sanitizeFileName = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'Clase';

const escapeHtml = (unsafe: string): string =>
  unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

interface ScannerStorageContextValue {
  sessions: ClassSession[];
  activeSession: ClassSession | null;
  activeSessionId: string | null;
  setActiveSessionId: (id: string) => void;
  createSession: (subject: string, topic: string) => Promise<ClassSession>;
  updateSessionMeta: (id: string, subject: string, topic: string) => void;
  deleteSession: (id: string) => Promise<void>;
  addPageToSession: (
    sessionId: string,
    base64Jpeg: string,
    filterMode: 'clean' | 'bw' | 'original',
    width: number,
    height: number,
  ) => Promise<ScannedPage>;
  removePageFromSession: (sessionId: string, pageId: string) => Promise<void>;
  exportAndSharePdf: (sessionId: string) => Promise<string>;
  shareSingleImage: (uri: string) => Promise<void>;
}

const ScannerStorageContext = createContext<ScannerStorageContextValue | null>(null);

export const ScannerStorageProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [activeSessionId, setActiveSessionIdState] = useState<string | null>(null);

  const persistSessions = useCallback((next: ClassSession[]) => {
    setSessions(next);
    AsyncStorage.setItem(SESSIONS_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const setActiveSessionId = useCallback((id: string) => {
    setActiveSessionIdState(id);
    AsyncStorage.setItem(ACTIVE_SESSION_KEY, id).catch(() => {});
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const dir = getScansDir();
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
        const [rawSessions, rawActive] = await Promise.all([
          AsyncStorage.getItem(SESSIONS_KEY),
          AsyncStorage.getItem(ACTIVE_SESSION_KEY),
        ]);
        if (rawSessions) {
          const parsed = JSON.parse(rawSessions) as ClassSession[];
          setSessions(parsed);
          if (rawActive && parsed.some((s) => s.id === rawActive)) {
            setActiveSessionIdState(rawActive);
          } else if (parsed.length > 0) {
            setActiveSessionIdState(parsed[0].id);
          }
        } else {
          const initial: ClassSession = {
            id: `cls_${Date.now()}`,
            subject: 'Clase General',
            topic: 'Apuntes de pizarra',
            createdAt: new Date().toISOString(),
            pages: [],
          };
          setSessions([initial]);
          setActiveSessionIdState(initial.id);
          AsyncStorage.setItem(SESSIONS_KEY, JSON.stringify([initial])).catch(() => {});
          AsyncStorage.setItem(ACTIVE_SESSION_KEY, initial.id).catch(() => {});
        }
      } catch {
        // Fallback seguro
      }
    })();
  }, []);

  const createSession = useCallback(
    async (subject: string, topic: string): Promise<ClassSession> => {
      const created: ClassSession = {
        id: `cls_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        subject: subject.trim() || 'Clase sin titulo',
        topic: topic.trim() || 'Pizarras escaneadas',
        createdAt: new Date().toISOString(),
        pages: [],
      };
      const next = [created, ...sessions];
      persistSessions(next);
      setActiveSessionId(created.id);
      return created;
    },
    [persistSessions, sessions, setActiveSessionId],
  );

  const updateSessionMeta = useCallback(
    (id: string, subject: string, topic: string) => {
      const next = sessions.map((s) =>
        s.id === id
          ? {
              ...s,
              subject: subject.trim() || s.subject,
              topic: topic.trim() || s.topic,
            }
          : s,
      );
      persistSessions(next);
    },
    [persistSessions, sessions],
  );

  const deleteSession = useCallback(
    async (id: string) => {
      const target = sessions.find((s) => s.id === id);
      if (target) {
        for (const p of target.pages) {
          await FileSystem.deleteAsync(p.uri, { idempotent: true }).catch(() => {});
        }
        if (target.lastPdfUri) {
          await FileSystem.deleteAsync(target.lastPdfUri, { idempotent: true }).catch(() => {});
        }
      }
      const next = sessions.filter((s) => s.id !== id);
      persistSessions(next);
      if (activeSessionId === id) {
        setActiveSessionIdState(next[0]?.id ?? null);
      }
    },
    [activeSessionId, persistSessions, sessions],
  );

  const addPageToSession = useCallback(
    async (
      sessionId: string,
      base64Jpeg: string,
      filterMode: 'clean' | 'bw' | 'original',
      width: number,
      height: number,
    ): Promise<ScannedPage> => {
      const dir = getScansDir();
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});

      const cleanB64 = base64Jpeg.replace(/^data:image\/\w+;base64,/, '');
      const pageId = `pg_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const fileUri = `${dir}${pageId}.jpg`;

      await FileSystem.writeAsStringAsync(fileUri, cleanB64, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const page: ScannedPage = {
        id: pageId,
        uri: fileUri,
        createdAt: new Date().toISOString(),
        filterMode,
        width,
        height,
      };

      const next = sessions.map((s) =>
        s.id === sessionId ? { ...s, pages: [...s.pages, page] } : s,
      );
      persistSessions(next);
      return page;
    },
    [persistSessions, sessions],
  );

  const removePageFromSession = useCallback(
    async (sessionId: string, pageId: string) => {
      const target = sessions.find((s) => s.id === sessionId);
      const page = target?.pages.find((p) => p.id === pageId);
      if (page) {
        await FileSystem.deleteAsync(page.uri, { idempotent: true }).catch(() => {});
      }
      const next = sessions.map((s) =>
        s.id === sessionId
          ? { ...s, pages: s.pages.filter((p) => p.id !== pageId) }
          : s,
      );
      persistSessions(next);
    },
    [persistSessions, sessions],
  );

  const exportAndSharePdf = useCallback(
    async (sessionId: string): Promise<string> => {
      const session = sessions.find((s) => s.id === sessionId);
      if (!session || session.pages.length === 0) {
        throw new Error('No hay pizarras escaneadas en esta clase.');
      }

      const dateObj = new Date(session.createdAt);
      const dateStr = dateObj.toLocaleDateString('es-VE', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
      const shortDate = dateObj.toISOString().slice(0, 10);

      const pageHtmlBlocks: string[] = [];
      for (let idx = 0; idx < session.pages.length; idx++) {
        const page = session.pages[idx];
        const b64 = await FileSystem.readAsStringAsync(page.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const captureTime = new Date(page.createdAt).toLocaleTimeString('es-VE', {
          hour: '2-digit',
          minute: '2-digit',
        });

        pageHtmlBlocks.push(`
          <div class="sheet">
            <div class="header">
              <div>
                <div class="title">${escapeHtml(session.subject)}</div>
                <div class="subtitle">${escapeHtml(session.topic)}</div>
              </div>
              <div class="meta">
                <div>${escapeHtml(dateStr)}</div>
                <div>Pizarra ${idx + 1} de ${session.pages.length} &middot; ${escapeHtml(captureTime)}</div>
              </div>
            </div>
            <div class="board-frame">
              <img src="data:image/jpeg;base64,${b64}" alt="Pizarra ${idx + 1}" />
            </div>
            <div class="footer">
              Digitalizado con Sistema Limpiador y Escáner Robótico de Pizarras
            </div>
          </div>
        `);
      }

      const html = `<!DOCTYPE html>
        <html lang="es">
        <head>
          <meta charset="utf-8" />
          <style>
            @page { size: landscape; margin: 12mm; }
            body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; }
            .sheet { page-break-after: always; display: flex; flex-direction: column; height: 100%; }
            .sheet:last-child { page-break-after: auto; }
            .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0284c7; padding-bottom: 6px; margin-bottom: 10px; }
            .title { font-size: 18px; font-weight: bold; color: #0f172a; }
            .subtitle { font-size: 13px; color: #334155; margin-top: 2px; }
            .meta { text-align: right; font-size: 11px; color: #475569; }
            .board-frame { flex: 1; display: flex; align-items: center; justify-content: center; border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px; background: #ffffff; }
            .board-frame img { max-width: 100%; max-height: 155mm; object-fit: contain; }
            .footer { margin-top: 6px; font-size: 10px; color: #64748b; text-align: center; }
          </style>
        </head>
        <body>
          ${pageHtmlBlocks.join('\n')}
        </body>
        </html>`;

      const { uri: tempPdfUri } = await Print.printToFileAsync({ html });
      const dir = getScansDir();
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
      const pdfName = `Apuntes_${sanitizeFileName(session.subject)}_${shortDate}.pdf`;
      const finalUri = `${dir}${pdfName}`;

      await FileSystem.deleteAsync(finalUri, { idempotent: true }).catch(() => {});
      await FileSystem.copyAsync({ from: tempPdfUri, to: finalUri });

      const next = sessions.map((s) =>
        s.id === sessionId ? { ...s, lastPdfUri: finalUri } : s,
      );
      persistSessions(next);

      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        throw new Error('La función nativa de compartir no está disponible en este dispositivo.');
      }

      await Sharing.shareAsync(finalUri, {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
        dialogTitle: 'Guardar apuntes en Google Drive',
      });

      return finalUri;
    },
    [persistSessions, sessions],
  );

  const shareSingleImage = useCallback(async (uri: string) => {
    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      throw new Error('Compartir no está disponible en este dispositivo.');
    }
    await Sharing.shareAsync(uri, {
      mimeType: 'image/jpeg',
      UTI: 'public.jpeg',
      dialogTitle: 'Compartir pizarra en Google Drive',
    });
  }, []);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null;

  return (
    <ScannerStorageContext.Provider
      value={{
        sessions,
        activeSession,
        activeSessionId: activeSession?.id ?? null,
        setActiveSessionId,
        createSession,
        updateSessionMeta,
        deleteSession,
        addPageToSession,
        removePageFromSession,
        exportAndSharePdf,
        shareSingleImage,
      }}
    >
      {children}
    </ScannerStorageContext.Provider>
  );
};

export function useScannerStorage(): ScannerStorageContextValue {
  const ctx = useContext(ScannerStorageContext);
  if (!ctx) {
    throw new Error('useScannerStorage debe usarse dentro de ScannerStorageProvider');
  }
  return ctx;
}
