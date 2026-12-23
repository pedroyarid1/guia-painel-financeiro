import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { InsightsResponse } from '../../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { useApi } from '../../api/useApi.ts';
import { Button, Card, Chip, ChipSet, Icon, Menu, Text } from '../../design/components/index.ts';
import { RichText } from '../../design/finance/index.ts';
import { AsyncContent, Page } from '../../design/page/Page.tsx';
import { useSnackbar } from '../../design/providers/SnackbarProvider.tsx';
import { useMeta } from '../../state/meta.tsx';

const SEV_ICON: Record<string, { icon: string; tone: string }> = {
  alert: { icon: 'error', tone: 'error' },
  warning: { icon: 'warning', tone: 'warning' },
  info: { icon: 'info', tone: 'primary' },
};

export default function InsightsPage() {
  const { version, bumpVersion } = useMeta();
  const snack = useSnackbar();
  const navigate = useNavigate();
  const [showDismissed, setShowDismissed] = useState(false);
  const res = useApi<InsightsResponse>(`/api/insights${showDismissed ? '?includeDismissed=1' : ''}`, version);

  const dismissOne = async (id: string) => {
    await api.dismissInsight(id, 'one');
    bumpVersion();
    snack.showUndo('Sugestão dispensada.', async () => {
      await api.restoreInsight(id);
      bumpVersion();
    });
  };

  const muteType = async (id: string, type: string) => {
    await api.dismissInsight(id, 'type');
    bumpVersion();
    snack.showUndo('Tipo de alerta silenciado.', async () => {
      await api.unmuteInsightType(type);
      bumpVersion();
    });
  };

  return (
    <Page
      width="narrow"
      title="Sugestões"
      subtitle="12 alertas calculados localmente a cada sincronização"
      actions={
        <Button variant="text" size="sm" onClick={() => setShowDismissed((v) => !v)}>
          {showDismissed ? 'Ocultar dispensadas' : 'Ver dispensadas'}
        </Button>
      }
    >
      <AsyncContent
        data={res.data}
        loading={res.loading}
        error={res.error}
        onRetry={res.reload}
        isEmpty={(d) => d.items.length === 0 && d.mutedTypes.length === 0}
        empty={{
          icon: 'check_circle',
          title: 'Tudo em ordem',
          description: 'Nenhuma sugestão pendente no momento.',
        }}
      >
        {(d) => (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {d.items.map((ins) => {
              const sev = SEV_ICON[ins.severity] ?? SEV_ICON.info;
              return (
                <Card key={ins.id} variant={ins.dismissedAt ? 'filled' : 'elevated'}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                    <Icon
                      name={sev.icon}
                      size={22}
                      filled
                      style={{ color: `var(--md-sys-color-${sev.tone})`, marginTop: 2 }}
                    />
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <Text variant="titleMedium" emphasized>
                        <RichText parts={ins.titleParts} />
                      </Text>
                      <Text variant="bodyMedium" color="muted">
                        <RichText parts={ins.bodyParts} />
                      </Text>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                        {ins.link && (
                          <Button variant="tonal" size="xs" onClick={() => navigate(ins.link!)}>
                            Ver detalhes
                          </Button>
                        )}
                        {!ins.dismissedAt ? (
                          <>
                            <Button variant="text" size="xs" onClick={() => void dismissOne(ins.id)}>
                              Entendi
                            </Button>
                            <Menu
                              trigger={({ onClick }) => (
                                <Button variant="text" size="xs" icon="more_horiz" onClick={onClick}>
                                  Opções
                                </Button>
                              )}
                              items={[
                                {
                                  label: 'Não mostrar mais deste tipo',
                                  icon: 'notifications_off',
                                  onClick: () => void muteType(ins.id, ins.type),
                                },
                              ]}
                            />
                          </>
                        ) : (
                          <Button
                            variant="text"
                            size="xs"
                            onClick={async () => {
                              await api.restoreInsight(ins.id);
                              bumpVersion();
                            }}
                          >
                            Restaurar
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}

            {d.mutedTypes.length > 0 && (
              <Card variant="tonal">
                <Text variant="titleSmall" emphasized style={{ marginBottom: 8 }}>
                  Tipos silenciados
                </Text>
                <ChipSet>
                  {d.mutedTypes.map((t) => (
                    <Chip
                      key={t}
                      label={t}
                      icon="notifications_active"
                      onClick={async () => {
                        await api.unmuteInsightType(t);
                        bumpVersion();
                      }}
                    />
                  ))}
                </ChipSet>
              </Card>
            )}
          </div>
        )}
      </AsyncContent>
    </Page>
  );
}
