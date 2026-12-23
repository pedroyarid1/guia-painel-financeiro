import { useState } from 'react';
import { CATEGORY_TREE } from '../../../../server/src/domain/categories.ts';
import { DonutChart, HorizontalBars, Sparkline } from '../../design/charts/index.ts';
import { categoryTone } from '../../design/color.ts';
import {
  Badge,
  Button,
  Card,
  Chip,
  ChipSet,
  DetailSheet,
  Dialog,
  LinearProgress,
  QrCode,
  SearchBar,
  SegmentedButtons,
  Switch,
  Tabs,
  Text,
} from '../../design/components/index.ts';
import {
  CategoryChip,
  CategoryIcon,
  Delta,
  Money,
  StatCard,
  SyncStatus,
} from '../../design/finance/index.ts';
import { Grid, GridItem, Page } from '../../design/page/Page.tsx';
import { useTheme } from '../../design/providers/ThemeProvider.tsx';

export default function DesignPage() {
  const { theme, toggle } = useTheme();
  const [seg, setSeg] = useState<'bill' | 'purchase'>('bill');
  const [tab, setTab] = useState<'all' | 'review'>('all');
  const [q, setQ] = useState('');
  const [sw, setSw] = useState(true);
  const [dlg, setDlg] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [hoverCat, setHoverCat] = useState<string | null>(null);

  const sampleCats = CATEGORY_TREE.slice(6, 12);

  return (
    <Page
      title="Galeria Design System"
      subtitle="Material 3 Expressive · tokens gerados a partir de SEED_COLOR"
      actions={
        <Button variant="tonal" icon={theme === 'dark' ? 'light_mode' : 'dark_mode'} onClick={toggle}>
          Tema: {theme === 'dark' ? 'Escuro' : 'Claro'}
        </Button>
      }
    >
      <Grid>
        <GridItem md={6}>
          <StatCard
            variant="primary"
            label="Patrimônio exemplo"
            hero={<Money cents={24852045} />}
            delta={<Delta value={3.4} kind="pct" goodWhen="up" />}
            footer={<Sparkline values={[220, 224, 229, 227, 236, 241, 248]} color="currentColor" />}
          />
        </GridItem>
        <GridItem md={6}>
          <Card variant="elevated" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Text variant="titleMedium" emphasized>
              Ações e estados
            </Text>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Button variant="filled" icon="sync">
                Filled
              </Button>
              <Button variant="tonal">Tonal</Button>
              <Button variant="outlined">Outlined</Button>
              <Button variant="text">Text</Button>
              <Button variant="danger" onClick={() => setDlg(true)}>
                Abrir dialog
              </Button>
              <Button variant="tonal" onClick={() => setSheet(true)}>
                Abrir folha
              </Button>
            </div>
            <SegmentedButtons
              ariaLabel="Critério"
              value={seg}
              onChange={setSeg}
              options={[
                { value: 'bill', label: 'Por fatura' },
                { value: 'purchase', label: 'Por compra' },
              ]}
            />
            <LinearProgress value={68} wavy />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <SyncStatus state="ok" />
              <SyncStatus state="stale" />
              <SyncStatus state="auth_expired" />
              <Badge count={7} />
            </div>
          </Card>
        </GridItem>

        <GridItem md={6}>
          <Card variant="elevated" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Text variant="titleMedium" emphasized>
              Campos, abas e chips
            </Text>
            <Tabs
              value={tab}
              onChange={setTab}
              items={[
                { value: 'all', label: 'Todas' },
                { value: 'review', label: 'Para revisar', badge: 4 },
              ]}
            />
            <SearchBar value={q} onChange={setQ} placeholder="Buscar descrição ou valor (ex.: 187,40)" />
            <ChipSet>
              <Chip label="Selecionado" selected />
              <Chip label="Conta" icon="account_balance" />
              <Chip label="Com remoção" onRemove={() => {}} />
            </ChipSet>
            <Switch
              checked={sw}
              onChange={setSw}
              label="Aplicar regra ao histórico"
              description="Recategoriza lançamentos parecidos"
            />
          </Card>
        </GridItem>

        <GridItem md={6}>
          <Card variant="elevated" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Text variant="titleMedium" emphasized>
              Categorias (contraste WCAG verificado)
            </Text>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {sampleCats.map((c) => (
                <CategoryChip
                  key={c.id}
                  name={c.name}
                  color={c.color}
                  icon={c.icon}
                  selected={hoverCat === c.id}
                  onClick={() => setHoverCat(c.id)}
                />
              ))}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {CATEGORY_TREE.slice(0, 10).map((c) => {
                const t = categoryTone(c.color, theme);
                return (
                  <div
                    key={c.id}
                    title={`${c.name} (${t.color})`}
                    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}
                  >
                    <CategoryIcon color={c.color} icon={c.icon} size={36} />
                  </div>
                );
              })}
            </div>
          </Card>
        </GridItem>

        <GridItem md={6}>
          <Card variant="elevated">
            <Text variant="titleMedium" emphasized style={{ marginBottom: 8 }}>
              Donut interativo
            </Text>
            <DonutChart
              slices={[
                { id: '17', name: 'Moradia', color: '#F4511E', valueCents: 398000 },
                { id: '10', name: 'Mercado', color: '#43A047', valueCents: 145000 },
                { id: '11', name: 'Alimentação', color: '#FB8C00', valueCents: 98000 },
              ]}
              totalCents={641000}
              activeId={hoverCat}
              onHover={setHoverCat}
              onSelect={setHoverCat}
            />
          </Card>
        </GridItem>

        <GridItem md={6}>
          <Card variant="elevated" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Text variant="titleMedium" emphasized>
              Barras e QR Code Pix (uqr)
            </Text>
            <HorizontalBars
              items={[
                { name: 'Renda fixa', amountCents: 15800000, share: 0.65 },
                { name: 'Ações & ETFs', amountCents: 5200000, share: 0.22 },
                { name: 'Exterior', amountCents: 3100000, share: 0.13 },
              ]}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <QrCode
                value="00020126330014br.gov.bcb.pix0111123456789015204000053039865802BR5907EXEMPLO6009SAO PAULO62070503***6304ABCD"
                size={96}
                label="QR Code exemplo"
              />
              <Text variant="bodySmall" color="muted">
                QR Code SVG gerado localmente com `uqr`, sem enviar dados a servidores externos.
              </Text>
            </div>
          </Card>
        </GridItem>
      </Grid>

      <Dialog open={dlg} onClose={() => setDlg(false)} title="Exemplo de diálogo">
        <Text variant="bodyMedium" color="muted">
          Modais confirmam ações críticas (como pagamentos e exclusão de regras).
        </Text>
      </Dialog>
      <DetailSheet
        open={sheet}
        onClose={() => setSheet(false)}
        title="Folha adaptativa"
        subtitle="SidePanel no desktop · BottomSheet no Android"
      >
        <Text variant="bodyMedium">Arraste a alça superior para baixo no celular para fechar.</Text>
      </DetailSheet>
    </Page>
  );
}
