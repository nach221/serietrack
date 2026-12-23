import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import type { AppBackup } from '../types';
import { decryptPayload, encryptPayload } from './crypto';

// Opaque filenames stored inside Google Drive's private hidden appDataFolder
const CFG_FILE_NAME = 'st_cfg_9f3a.dat';
const LIB_FILE_NAME = 'st_lib_7c2e.dat';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const GOOGLE_USERINFO_API = 'https://www.googleapis.com/oauth2/v3/userinfo';
const OAUTH_SCOPES = 'https://www.googleapis.com/auth/drive.appdata openid email profile';

interface DriveFileRef {
  id: string;
  name: string;
  modifiedTime?: string;
}

export interface GoogleUserInfo {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

export interface GoogleAuthSession {
  accessToken: string;
  user: GoogleUserInfo;
}

export interface CloudRestoreResult {
  tmdbKey: string | null;
  backup: AppBackup | null;
  foundConfigFile: boolean;
  foundBackupFile: boolean;
}

interface GisTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GisWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          callback: (resp: GisTokenResponse) => void;
          error_callback?: (err: { type?: string; message?: string }) => void;
        }) => {
          requestAccessToken: (opts?: { prompt?: string }) => void;
        };
      };
    };
  };
}

let gisLoadPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  const w = window as GisWindow;
  if (w.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('No se pudo cargar Google Identity')));
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('No se pudo cargar Google Identity'));
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

let initializedClientId: string | null = null;

async function signInWithGoogleNative(clientId: string): Promise<GoogleAuthSession> {
  if (initializedClientId !== clientId) {
    await SocialLogin.initialize({
      google: {
        webClientId: clientId,
        mode: 'online',
      },
    });
    initializedClientId = clientId;
  }

  const res = await SocialLogin.login({
    provider: 'google',
    options: {
      scopes: ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/drive.appdata'],
      style: 'standard',
      forceRefreshToken: true,
    },
  });

  if (res.result.responseType !== 'online') {
    throw new Error('Respuesta inesperada de Google Sign-In.');
  }

  const accessToken = res.result.accessToken?.token;
  if (!accessToken) {
    throw new Error(
      'Google no devolvió un token de acceso a Drive. Revisa que el Client ID de tipo Android (paquete com.serietrack.app + SHA-1) esté creado en Google Cloud Console.'
    );
  }

  // Always resolve canonical `sub` from userinfo so AES-256-GCM key matches Web identically
  const userRes = await fetch(GOOGLE_USERINFO_API, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (userRes.ok) {
    const user = (await userRes.json()) as GoogleUserInfo;
    if (user.sub) return { accessToken, user };
  }

  const profile = res.result.profile;
  if (!profile.id || !profile.email) {
    throw new Error('No se pudo obtener el perfil de Google.');
  }
  return {
    accessToken,
    user: {
      sub: profile.id,
      email: profile.email,
      name: profile.name ?? undefined,
      picture: profile.imageUrl ?? undefined,
    },
  };
}

export async function signInWithGoogle(clientId: string): Promise<GoogleAuthSession> {
  const trimmedId = clientId.trim();
  if (!trimmedId) {
    throw new Error('Configura tu Google OAuth Client ID antes de iniciar sesión.');
  }

  if (Capacitor.isNativePlatform()) {
    return signInWithGoogleNative(trimmedId);
  }

  await loadGoogleIdentityScript();
  const w = window as GisWindow;
  const oauth2 = w.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Identity no está disponible en este navegador.');
  }

  const accessToken = await new Promise<string>((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: trimmedId,
      scope: OAUTH_SCOPES,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Inicio de sesión cancelado'));
          return;
        }
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(new Error(err.message || err.type || 'Error al abrir la ventana de Google'));
      },
    });
    tokenClient.requestAccessToken({ prompt: 'select_account' });
  });

  const userRes = await fetch(GOOGLE_USERINFO_API, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!userRes.ok) {
    throw new Error('No se pudo obtener la información de la cuenta de Google.');
  }
  const user = (await userRes.json()) as GoogleUserInfo;
  if (!user.sub) {
    throw new Error('Respuesta de Google incompleta.');
  }

  return { accessToken, user };
}

async function findAppDataFile(
  accessToken: string,
  fileName: string
): Promise<DriveFileRef | null> {
  const q = encodeURIComponent(`name='${fileName}' and trashed=false`);
  const url = `${DRIVE_API}/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)&pageSize=1`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Error consultando Google Drive (${res.status})`);
  }
  const data = (await res.json()) as { files?: DriveFileRef[] };
  return data.files?.[0] ?? null;
}

async function uploadAppDataFile(
  accessToken: string,
  fileName: string,
  content: string
): Promise<void> {
  const existing = await findAppDataFile(accessToken, fileName);

  if (existing) {
    const res = await fetch(`${DRIVE_UPLOAD_API}/files/${existing.id}?uploadType=media`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/octet-stream',
      },
      body: content,
    });
    if (!res.ok) {
      throw new Error(`Error actualizando archivo en Drive (${res.status})`);
    }
    return;
  }

  const boundary = 'serietrack_boundary_9f3a';
  const metadata = JSON.stringify({
    name: fileName,
    parents: ['appDataFolder'],
  });

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/octet-stream\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const res = await fetch(`${DRIVE_UPLOAD_API}/files?uploadType=multipart`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!res.ok) {
    throw new Error(`Error creando archivo en Drive (${res.status})`);
  }
}

async function downloadAppDataFile(accessToken: string, fileId: string): Promise<string> {
  const res = await fetch(`${DRIVE_API}/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Error descargando archivo de Drive (${res.status})`);
  }
  return res.text();
}

export async function pushEncryptedSyncToDrive(
  session: GoogleAuthSession,
  passphrase: string,
  backup: AppBackup,
  tmdbKey: string
): Promise<void> {
  const cleanBackup: AppBackup = {
    version: 1,
    exportedAt: backup.exportedAt,
    shows: backup.shows,
    recentSearches: backup.recentSearches,
  };

  // Encrypt series backup into opaque file
  const encryptedLib = await encryptPayload(cleanBackup, session.user.sub, passphrase);
  await uploadAppDataFile(session.accessToken, LIB_FILE_NAME, encryptedLib);

  // Encrypt API key separately into opaque config file (no readable key name)
  if (tmdbKey.trim()) {
    const encryptedCfg = await encryptPayload(
      { k: tmdbKey.trim(), t: Date.now() },
      session.user.sub,
      passphrase
    );
    await uploadAppDataFile(session.accessToken, CFG_FILE_NAME, encryptedCfg);
  }
}

export async function pullEncryptedSyncFromDrive(
  session: GoogleAuthSession,
  passphrase: string
): Promise<CloudRestoreResult> {
  const [cfgFile, libFile] = await Promise.all([
    findAppDataFile(session.accessToken, CFG_FILE_NAME),
    findAppDataFile(session.accessToken, LIB_FILE_NAME),
  ]);

  let tmdbKey: string | null = null;
  let backup: AppBackup | null = null;

  if (cfgFile) {
    const rawCfg = await downloadAppDataFile(session.accessToken, cfgFile.id);
    const decoded = await decryptPayload<{ k?: string }>(rawCfg, session.user.sub, passphrase);
    if (decoded && typeof decoded.k === 'string' && decoded.k.trim()) {
      tmdbKey = decoded.k.trim();
    }
  }

  if (libFile) {
    const rawLib = await downloadAppDataFile(session.accessToken, libFile.id);
    backup = await decryptPayload<AppBackup>(rawLib, session.user.sub, passphrase);
  }

  return {
    tmdbKey,
    backup,
    foundConfigFile: Boolean(cfgFile),
    foundBackupFile: Boolean(libFile),
  };
}
