import { type ReactNode, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Button, DetailSheet, Icon, IconButton, List, ListItem, Text } from './design/components/index.ts';
import { MonthPicker, SyncStatus } from './design/finance/index.ts';
import { usePrivacy } from './design/providers/PrivacyProvider.tsx';
import { useTheme } from './design/providers/ThemeProvider.tsx';
import { ROUTE } from './links.ts';
import { useAuth } from './state/auth.tsx';
import { useMeta } from './state/meta.tsx';
import { useMonth } from './state/month.tsx';
import { usePwaInstall } from './state/pwa.ts';
import { useGlobalShortcuts } from './state/shortcuts.ts';
import { useSyncAction } from './state/syncAction.ts';

const NAV_ITEMS = [
  { to: ROUTE.overview, label: 'Visão geral', short: 'Início', icon: 'home' },
  { to: ROUTE.spending, label: 'Gastos', short: 'Gastos', icon: 'donut_large' },
  { to: ROUTE.transactions, label: 'Transações', short: 'Extrato', icon: 'receipt_long' },
  { to: ROUTE.cards, label: 'Cartões', short: 'Cartões', icon: 'credit_card' },
  { to: ROUTE.investments, label: 'Investimentos', short: 'Carteira', icon: 'trending_up' },
  { to: ROUTE.payments, label: 'Pagamentos', short: 'Pagar', icon: 'qr_code_2' },
  { to: ROUTE.insights, label: 'Sugestões', short: 'Alertas', icon: 'lightbulb' },
  { to: ROUTE.connections, label: 'Conexões e ajustes', short: 'Ajustes', icon: 'settings' },
];

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { month, setMonth } = useMonth();
  const { meta, bumpVersion } = useMeta();
  const {
    user,
    loading: authLoading,
    authError,
    embeddedFallbackUrl,
    signInWithGoogle,
    signOutUser,
  } = useAuth();
  const { canInstall, install } = usePwaInstall();
  const { syncing, triggerSync } = useSyncAction();
  const { hidden, toggle: togglePrivacy } = usePrivacy();
  const { theme, toggle: toggleTheme } = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  useGlobalShortcuts();

  const isActive = (to: string) => (to === '/' ? pathname === '/' : pathname.startsWith(to));
  const primaryMobile = NAV_ITEMS.slice(0, 4);
  const moreMobile = NAV_ITEMS.slice(4);

  const handleSignIn = async () => {
    const signed = await signInWithGoogle();
    if (signed) bumpVersion();
  };

  const handleSignOut = async () => {
    setAccountOpen(false);
    await signOutUser();
    bumpVersion();
  };

  return (
    <div className="pf-shell">
      <aside className="pf-rail" aria-label="Navegação principal">
        <Link to={ROUTE.overview} className="pf-rail-brand">
          <Icon name="monitoring" size={26} filled />
          <span className="pf-rail-label">Painel Fin.</span>
        </Link>
        {NAV_ITEMS.map((item) => {
          const active = isActive(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`pf-rail-item md-state-layer ${active ? 'is-active' : ''}`}
              title={item.label}
            >
              <Icon name={item.icon} size={22} filled={active} />
              <span className="pf-rail-item-text">{item.label}</span>
            </Link>
          );
        })}
      </aside>

      <header className="pf-topbar">
        <div className="pf-topbar-group">
          <MonthPicker
            month={month}
            minMonth={meta?.firstMonth}
            maxMonth={meta?.lastMonth}
            onChange={setMonth}
          />
          {meta && <SyncStatus state={meta.syncHealth} compact />}
        </div>
        <div className="pf-topbar-group">
          {meta?.cloudMode &&
            !authLoading &&
            (user ? (
              <Button
                variant="tonal"
                size="sm"
                icon="account_circle"
                onClick={() => setAccountOpen(true)}
                title="Conta conectada"
              >
                {user.displayName?.split(' ')[0] || 'Conta'}
              </Button>
            ) : (
              <Button variant="filled" size="sm" icon="login" onClick={() => void handleSignIn()}>
                Entrar com Google
              </Button>
            ))}
          <IconButton
            icon="sync"
            label={syncing ? 'Sincronizando…' : 'Buscar novidades (r)'}
            onClick={() => void triggerSync()}
            disabled={syncing}
          />
          <IconButton
            icon={hidden ? 'visibility_off' : 'visibility'}
            label={hidden ? 'Mostrar valores (Alt+H)' : 'Ocultar valores (Alt+H)'}
            onClick={togglePrivacy}
          />
          <IconButton
            icon={theme === 'dark' ? 'light_mode' : 'dark_mode'}
            label={theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
            onClick={toggleTheme}
          />
        </div>
      </header>

      <main className="pf-main">
        {authError && (
          <div
            role="alert"
            style={{
              margin: '8px 16px 0',
              padding: '10px 14px',
              borderRadius: 'var(--md-shape-md)',
              background: 'var(--md-sys-color-error-container)',
              color: 'var(--md-sys-color-on-error-container)',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 13,
            }}
          >
            <span>{authError}</span>
            {embeddedFallbackUrl && (
              <a
                href={embeddedFallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'inherit', fontWeight: 600, textDecoration: 'underline' }}
              >
                Abrir no navegador para entrar
              </a>
            )}
          </div>
        )}
        {children}
      </main>

      <nav className="pf-bottomnav" aria-label="Navegação mobile">
        {primaryMobile.map((item) => {
          const active = isActive(item.to);
          return (
            <Link key={item.to} to={item.to} className={`pf-bottomnav-item ${active ? 'is-active' : ''}`}>
              <span className="pf-bottomnav-pill">
                <Icon name={item.icon} size={21} filled={active} />
              </span>
              <span>{item.short}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={`pf-bottomnav-item ${moreMobile.some((m) => isActive(m.to)) ? 'is-active' : ''}`}
          onClick={() => setMoreOpen(true)}
        >
          <span className="pf-bottomnav-pill">
            <Icon name="menu" size={21} />
          </span>
          <span>Mais</span>
        </button>
      </nav>

      <DetailSheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Mais telas">
        <List segmented>
          {moreMobile.map((item) => (
            <ListItem
              key={item.to}
              leading={<Icon name={item.icon} size={22} filled={isActive(item.to)} />}
              title={item.label}
              onClick={() => {
                setMoreOpen(false);
                navigate(item.to);
              }}
            />
          ))}
          {canInstall && (
            <ListItem
              leading={<Icon name="install_mobile" size={22} />}
              title="Instalar aplicativo"
              subtitle="Salvar na tela inicial como app"
              onClick={() => {
                setMoreOpen(false);
                void install();
              }}
            />
          )}
          <ListItem
            leading={<Icon name="palette" size={22} />}
            title="Galeria Design System"
            onClick={() => {
              setMoreOpen(false);
              navigate(ROUTE.design);
            }}
          />
        </List>
      </DetailSheet>

      <DetailSheet open={accountOpen} onClose={() => setAccountOpen(false)} title="Sua conta">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {user && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Text variant="titleMedium" emphasized>
                {user.displayName || 'Usuário conectado'}
              </Text>
              {user.email && (
                <Text variant="bodySmall" color="muted">
                  {user.email}
                </Text>
              )}
            </div>
          )}
          <List segmented>
            <ListItem
              leading={<Icon name="settings" size={22} />}
              title="Conexões e ajustes"
              subtitle="Pluggy Passport, contas ocultas e regras"
              onClick={() => {
                setAccountOpen(false);
                navigate(ROUTE.connections);
              }}
            />
            {canInstall && (
              <ListItem
                leading={<Icon name="install_mobile" size={22} />}
                title="Instalar aplicativo"
                subtitle="Abrir em tela cheia como app"
                onClick={() => {
                  setAccountOpen(false);
                  void install();
                }}
              />
            )}
          </List>
          <Button variant="outlined" icon="logout" onClick={() => void handleSignOut()}>
            Sair da conta
          </Button>
        </div>
      </DetailSheet>
    </div>
  );
}
