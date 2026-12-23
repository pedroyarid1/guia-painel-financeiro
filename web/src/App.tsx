import { useEffect, useState } from 'react';
import { BrowserRouter } from 'react-router';
import { api } from './api/client.ts';
import { Button, Card, Text, TextField } from './design/components/index.ts';
import { startFrameWatchdog } from './design/motion.ts';
import { PrivacyProvider } from './design/providers/PrivacyProvider.tsx';
import { SnackbarProvider } from './design/providers/SnackbarProvider.tsx';
import { ThemeProvider } from './design/providers/ThemeProvider.tsx';
import { Layout } from './Layout.tsx';
import { AppRoutes } from './routes.tsx';
import { AuthProvider, useAuth } from './state/auth.tsx';
import { MetaProvider } from './state/meta.tsx';
import { MonthProvider } from './state/month.tsx';

function AuthGate({ children }: { children: React.ReactNode }) {
  const { loading: authLoading } = useAuth();
  const [checked, setChecked] = useState(false);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    const url = new URL(window.location.href);
    const pairToken = url.searchParams.get('pairToken');

    const check = async () => {
      try {
        if (pairToken) {
          await api.pair(pairToken);
          url.searchParams.delete('pairToken');
          window.history.replaceState({}, '', url.toString());
        }
        const status = await api.authStatus();
        setNeedsAuth(!status.cloudMode && status.lanProtected && !status.authenticated);
      } catch {
        setNeedsAuth(false);
      } finally {
        setChecked(true);
      }
    };
    void check();
  }, [authLoading]);

  if (authLoading || !checked) return null;
  if (needsAuth) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
        }}
      >
        <Card
          variant="elevated"
          style={{ width: 'min(400px, 100%)', display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <Text variant="headlineSmall" emphasized>
            Parear dispositivo
          </Text>
          <Text variant="bodySmall" color="muted">
            Este servidor está exposto na rede local. Informe o APP_ACCESS_TOKEN configurado no .env.
          </Text>
          <TextField
            label="Token de acesso"
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            error={error}
          />
          <Button
            variant="filled"
            onClick={async () => {
              try {
                await api.pair(token.trim());
                setNeedsAuth(false);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Token inválido.');
              }
            }}
          >
            Conectar
          </Button>
        </Card>
      </div>
    );
  }
  return <>{children}</>;
}

export function App() {
  useEffect(() => startFrameWatchdog(), []);

  return (
    <ThemeProvider>
      <PrivacyProvider>
        <SnackbarProvider>
          <AuthProvider>
            <AuthGate>
              <BrowserRouter>
                <MonthProvider>
                  <MetaProvider>
                    <Layout>
                      <AppRoutes />
                    </Layout>
                  </MetaProvider>
                </MonthProvider>
              </BrowserRouter>
            </AuthGate>
          </AuthProvider>
        </SnackbarProvider>
      </PrivacyProvider>
    </ThemeProvider>
  );
}
