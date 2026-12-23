import fs from 'node:fs';
import path from 'node:path';
import { type App, getApps, initializeApp } from 'firebase-admin/app';
import { type Auth, getAuth } from 'firebase-admin/auth';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';

export interface FirebaseAppletConfig {
  projectId: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId: string;
}

const CONFIG_PATH = path.resolve('firebase-applet-config.json');

let cachedConfig: FirebaseAppletConfig | null | undefined;
let cachedApp: App | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export function readFirebaseAppletConfig(): FirebaseAppletConfig | null {
  if (cachedConfig !== undefined) return cachedConfig;
  if (!fs.existsSync(CONFIG_PATH)) {
    cachedConfig = null;
    return null;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as Partial<FirebaseAppletConfig>;
    if (!raw.projectId || !raw.firestoreDatabaseId) {
      cachedConfig = null;
      return null;
    }
    cachedConfig = {
      projectId: raw.projectId,
      appId: raw.appId,
      apiKey: raw.apiKey,
      authDomain: raw.authDomain,
      firestoreDatabaseId: raw.firestoreDatabaseId,
    };
    return cachedConfig;
  } catch {
    cachedConfig = null;
    return null;
  }
}

export function hasFirebaseAppletConfig(): boolean {
  return readFirebaseAppletConfig() !== null;
}

export function getFirebaseAdmin(): { app: App; auth: Auth; db: Firestore; config: FirebaseAppletConfig } {
  const config = readFirebaseAppletConfig();
  if (!config) {
    throw new Error('firebase-applet-config.json não encontrado ou incompleto.');
  }
  if (!cachedApp) {
    cachedApp = getApps()[0] ?? initializeApp({ projectId: config.projectId });
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }
  if (!cachedDb) {
    cachedDb = getFirestore(cachedApp, config.firestoreDatabaseId);
  }
  return { app: cachedApp, auth: cachedAuth, db: cachedDb, config };
}
