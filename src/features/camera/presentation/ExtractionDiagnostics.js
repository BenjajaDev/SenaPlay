import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import announce from '../../../core/a11y/announce';
import env from '../../../core/config/env';
import { AppText, Badge, BottomSheet, Button, Card, useFeedback } from '../../../shared/ui';
import { useAppTheme } from '../../../shared/theme/ThemeProvider';
import { useRemoteConfig } from '../../remoteConfig/presentation/RemoteConfigProvider';
import { extractionStatus } from '../data/extractionStatus';
import { shadowLog } from '../data/shadowLogRepository';
import { CRITERIA, FLAG_PRIMARY, FLAG_SHADOW } from '../domain/extractionConfig';
import { formatSummary, summarizeShadowLog, verdictLabel } from '../domain/shadowLog';

const REFRESH_MS = 3000;
const RECENT_ATTEMPTS = 8;

const VERDICT_TONE = { go: 'success', 'no-go': 'danger', pendiente: 'warning', 'sin-datos': 'info' };
const VERDICT_ICON = { go: 'checkmark-circle', 'no-go': 'close-circle', pendiente: 'time', 'sin-datos': 'information-circle' };

const pct = (r) => (r == null ? '—' : `${Math.round(r * 100)} %`);
const ms = (v) => (v == null ? '—' : `${Math.round(v)} ms`);
const seconds = (v) => (v == null ? '—' : `${(v / 1000).toFixed(1)} s`);

function useStatus() {
  const [status, setStatus] = useState(extractionStatus.get());
  useEffect(() => extractionStatus.subscribe(setStatus), []);
  return status;
}

function CriterionRow({ criterion, theme }) {
  const state = criterion.ok === null ? 'pending' : criterion.ok ? 'ok' : 'fail';
  const icon = { pending: 'ellipse-outline', ok: 'checkmark-circle', fail: 'close-circle' }[state];
  const color = { pending: theme.colors.textMuted, ok: theme.colors.successText, fail: theme.colors.dangerText }[state];
  const word = { pending: 'sin datos', ok: 'cumple', fail: 'no cumple' }[state];
  return (
    <View style={styles.criterion} accessible accessibilityLabel={`${criterion.label}: ${word}. ${criterion.detail}`}>
      <Ionicons name={icon} size={20} color={color} />
      <View style={styles.flex}>
        <AppText variant="bodyStrong">{criterion.label}</AppText>
        <AppText variant="caption" tone="secondary">
          {criterion.id === 'top1'
            ? `${pct(criterion.value)} (meta ${pct(CRITERIA.top1Agreement)}) · ${criterion.detail}`
            : criterion.detail}
        </AppText>
      </View>
    </View>
  );
}

function AttemptRow({ record }) {
  if (record.tipo === 'principal') {
    return (
      <AppText variant="caption" tone={record.respaldo ? 'warning' : 'secondary'}>
        {record.respaldo
          ? `Principal · respaldo a JPEG: ${record.respaldo}`
          : `Principal · ${record.lm?.sena ?? '—'} · ${seconds(record.lm?.ms)}`}
      </AppText>
    );
  }
  const { jpeg, lm } = record;
  const verdict = record.top1Match === null ? 'sin comparar' : record.top1Match ? 'coinciden' : 'difieren';
  const tone = record.top1Match === null ? 'warning' : record.top1Match ? 'success' : 'danger';
  const icon = record.top1Match === null ? '!' : record.top1Match ? '✓' : '✕';
  return (
    <AppText variant="caption" tone={tone} accessibilityLabel={`Intento: ${verdict}`}>
      {`${icon} JPEG ${jpeg?.ok ? `${jpeg.sena} ${seconds(jpeg.ms)}` : 'error'} · Celular ${
        lm?.ok ? `${lm.sena} ${seconds(lm.ms)}` : `error: ${lm?.error ?? '—'}`
      }`}
    </AppText>
  );
}

/** Hoja con el resumen de la prueba de extracción en el celular y sus botones. */
export function ExtractionDiagnosticsSheet({ visible, onClose }) {
  const theme = useAppTheme();
  const { confirm, notify } = useFeedback();
  const { isEnabled } = useRemoteConfig();
  const status = useStatus();
  const [records, setRecords] = useState([]);

  const load = useCallback(async () => setRecords(await shadowLog.load()), []);

  useEffect(() => {
    if (!visible) return undefined;
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [visible, load]);

  const summary = useMemo(() => summarizeShadowLog(records), [records]);
  const recent = useMemo(() => [...records].reverse().slice(0, RECENT_ATTEMPTS), [records]);
  const primaryOn = isEnabled(FLAG_PRIMARY);
  const shadowOn = isEnabled(FLAG_SHADOW);

  const text = useCallback(
    () => formatSummary(summary, { appVersion: env.appVersion, server: env.aiServerUrl }),
    [summary],
  );

  const handleShare = async () => {
    try {
      await Share.share({ message: text() });
    } catch {
      notify({ tone: 'warning', title: 'No se pudo compartir', message: 'Inténtalo de nuevo.' });
    }
  };

  const handleClear = async () => {
    try {
      const done = await confirm({
        title: '¿Borrar los registros?',
        message: 'Se elimina el historial de esta prueba en este teléfono. No afecta a la app.',
        tone: 'danger',
        icon: 'trash-outline',
        confirmLabel: 'Borrar',
        onConfirm: () => shadowLog.clear(),
      });
      if (done) {
        setRecords([]);
        announce('Registros borrados');
        notify({ tone: 'success', message: 'Registros borrados.' });
      }
    } catch (error) {
      notify({ tone: 'danger', title: 'No se pudo borrar', message: error.message });
    }
  };

  const capability = status.capability;
  const extractor = status.extractor;
  const verdictTone = VERDICT_TONE[summary.verdict];

  return (
    <BottomSheet
      visible={visible}
      title="Diagnóstico de extracción"
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          <Button label="Compartir resumen" icon="share-outline" onPress={handleShare} disabled={!records.length} />
          <Button label="Borrar registros" icon="trash-outline" variant="danger" onPress={handleClear} disabled={!records.length} />
        </View>
      }
    >
      <View style={styles.badges}>
        <Badge label={primaryOn ? 'Principal activo' : shadowOn ? 'Sombra activa' : 'Apagado'} tone={primaryOn || shadowOn ? 'brand' : 'neutral'} icon="flag-outline" />
        <Badge
          label={capability?.ok ? 'Servidor listo' : 'Servidor sin landmarks'}
          tone={capability?.ok ? 'success' : 'warning'}
          icon={capability?.ok ? 'checkmark-circle' : 'alert-circle'}
        />
        <Badge
          label={`Extractor: ${extractor?.estado ?? 'sin iniciar'}`}
          tone={extractor?.estado === 'listo' ? 'success' : ['error', 'presupuesto'].includes(extractor?.estado) ? 'danger' : 'neutral'}
          icon="hardware-chip-outline"
        />
      </View>
      {capability && !capability.ok ? (
        <AppText variant="caption" tone="warning">{`Servidor: ${capability.reason}`}</AppText>
      ) : null}
      {extractor?.mensaje ? <AppText variant="caption" tone="danger">{extractor.mensaje}</AppText> : null}
      {extractor?.msCarga ? (
        <AppText variant="caption" tone="secondary">
          {`Modelo cargado en ${seconds(extractor.msCarga)}${extractor.shaVerificado === true ? ' · bytes verificados' : extractor.shaVerificado === false ? ' · sin verificar sha256' : ''}`}
        </AppText>
      ) : null}

      <Card variant="tone" tone={verdictTone} padding="md" style={styles.verdict}>
        <View style={styles.verdictRow} accessible accessibilityRole="summary" accessibilityLabel={`Veredicto: ${verdictLabel(summary.verdict)}`}>
          <Ionicons name={VERDICT_ICON[summary.verdict]} size={26} color={theme.colors[`${verdictTone}Text`]} />
          <View style={styles.flex}>
            <AppText variant="bodyStrong" tone={verdictTone}>{`Veredicto: ${verdictLabel(summary.verdict)}`}</AppText>
            <AppText variant="caption" tone="secondary">
              {`${summary.comparable} de ${summary.minAttempts} intentos comparados · ${summary.total} registros`}
            </AppText>
          </View>
        </View>
      </Card>

      <AppText variant="label" tone="secondary">Criterios</AppText>
      {summary.criteria.map((criterion) => (
        <CriterionRow key={criterion.id} criterion={criterion} theme={theme} />
      ))}

      <AppText variant="label" tone="secondary" style={styles.sectionGap}>Detalle</AppText>
      <AppText variant="caption">{`Top-1 (todos los comparables): ${pct(summary.top1All)} · top-3: ${pct(summary.top3All)}`}</AppText>
      <AppText variant="caption">{`Latencia JPEG p50/p95: ${ms(summary.latency.jpegP50)} / ${ms(summary.latency.jpegP95)}`}</AppText>
      <AppText variant="caption">{`Latencia celular p50/p95: ${ms(summary.latency.lmP50)} / ${ms(summary.latency.lmP95)}`}</AppText>
      <AppText variant="caption">{`Por cuadro en el celular p50/p95/máx: ${ms(summary.frameMs.p50)} / ${ms(summary.frameMs.p95)} / ${ms(summary.frameMs.max)}`}</AppText>
      <AppText variant="caption">{`Errores: landmarks ${summary.errors.landmarks} · extractor ${summary.errors.extractor} · respaldos ${summary.fallbacks}`}</AppText>

      <AppText variant="label" tone="secondary" style={styles.sectionGap}>Últimos intentos</AppText>
      {recent.length ? (
        recent.map((record) => <AttemptRow key={`${record.id}-${record.t}`} record={record} />)
      ) : (
        <AppText variant="caption" tone="muted">
          Aún no hay intentos. Haz señas con movimiento frente a la cámara (Traducción en vivo o Práctica) para registrarlos.
        </AppText>
      )}
    </BottomSheet>
  );
}

/**
 * Entrada discreta desde Perfil: solo aparece mientras alguno de los dos flags de extracción
 * está activo (se enciende y apaga desde el panel de administración, en tiempo real).
 */
export default function ExtractionDiagnosticsButton() {
  const { isEnabled } = useRemoteConfig();
  const [open, setOpen] = useState(false);
  if (!isEnabled(FLAG_SHADOW) && !isEnabled(FLAG_PRIMARY)) return null;
  return (
    <>
      <Button
        label="Diagnóstico de extracción"
        icon="pulse-outline"
        variant="secondary"
        onPress={() => setOpen(true)}
        accessibilityHint="Resultados de la prueba de landmarks en el celular"
      />
      <ExtractionDiagnosticsSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  verdict: { marginVertical: 4 },
  verdictRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  criterion: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 4 },
  sectionGap: { marginTop: 8 },
  footer: { gap: 8 },
});
