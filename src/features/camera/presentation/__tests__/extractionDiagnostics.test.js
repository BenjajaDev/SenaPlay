import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FeedbackProvider } from '../../../../shared/ui';
import { AppThemeProvider } from '../../../../shared/theme/ThemeProvider';
import { shadowLog } from '../../data/shadowLogRepository';
import { buildShadowRecord } from '../../domain/shadowLog';
import ExtractionDiagnosticsButton, { ExtractionDiagnosticsSheet } from '../ExtractionDiagnostics';

let mockFlags = {};
jest.mock('../../../remoteConfig/presentation/RemoteConfigProvider', () => ({
  useRemoteConfig: () => ({ isEnabled: (key) => Boolean(mockFlags[key]) }),
}));
jest.mock('../../data/shadowLogRepository', () => ({
  shadowLog: { load: jest.fn(), clear: jest.fn() },
}));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (node) => (
  <SafeAreaProvider initialMetrics={metrics}>
    <AppThemeProvider>
      <FeedbackProvider>{node}</FeedbackProvider>
    </AppThemeProvider>
  </SafeAreaProvider>
);

const ok = (sena) => ({
  ok: true,
  ms: 900,
  data: { 'seña': sena, confianza: 0.9, 'es_seña': true, alternativas: [] },
});

describe('ExtractionDiagnostics', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockFlags = {};
    shadowLog.load.mockResolvedValue([]);
  });
  afterEach(() => jest.useRealTimers());

  test('el botón no aparece con los dos flags apagados', async () => {
    await render(wrap(<ExtractionDiagnosticsButton />));
    expect(screen.queryByText('Diagnóstico de extracción')).toBeNull();
  });

  test('el botón aparece con el flag de sombra y abre la hoja', async () => {
    mockFlags = { 'camera.onDeviceLandmarksShadow': true };
    await render(wrap(<ExtractionDiagnosticsButton />));
    await fireEvent.press(screen.getByText('Diagnóstico de extracción'));
    expect(await screen.findByText('Veredicto: SIN DATOS')).toBeTruthy();
  });

  test('muestra el veredicto con texto, no solo color, y los criterios', async () => {
    mockFlags = { 'camera.onDeviceLandmarksShadow': true };
    shadowLog.load.mockResolvedValue([
      buildShadowRecord({ id: 'a', at: 1, jpeg: ok('hola'), lm: { ...ok('hola'), ms: 700 }, bytes: { jpeg: 1000, lm: 100 } }),
    ]);
    await render(wrap(<ExtractionDiagnosticsSheet visible onClose={() => {}} />));
    await act(async () => {});
    expect(screen.getByText('Veredicto: PENDIENTE (faltan intentos)')).toBeTruthy();
    expect(screen.getByText('Criterios')).toBeTruthy();
    expect(screen.getByText('1 de 30 intentos comparados · 1 registros')).toBeTruthy();
  });
});
