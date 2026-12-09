import { render } from '@testing-library/react-native';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { memoryStorage } from '../../../../../jest/fakes';
import { ServicesProvider } from '../../../../core/di/ServicesProvider';
import { createEventBus } from '../../../../core/events/EventBus';
import { AppThemeProvider } from '../../../../shared/theme/ThemeProvider';
import { FeedbackProvider } from '../../../../shared/ui';
import { RemoteConfigProvider } from '../../../remoteConfig/presentation/RemoteConfigProvider';
import { createTutorialRepository } from '../../data/TutorialRepository';
import { TutorialProvider } from '../TutorialProvider';

export const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

/** Servicios mínimos: solo el tutorial (en memoria) y, si se pide, flags remotos. */
export function makeServices({ initial = {}, flagRows = [], configRows = [], extra = {} } = {}) {
  const storage = memoryStorage(initial);
  const remoteConfig = {
    getCached: async () => null,
    fetch: async () => ({ configRows, flagRows, fetchedAt: 1, source: 'remote' }),
    subscribe: () => () => {},
  };
  return { storage, services: { events: createEventBus(), tutorial: createTutorialRepository({ storage }), remoteConfig, ...extra } };
}

// En Jest no hay layout nativo: `measureInWindow` del View simulado nunca responde. Por defecto
// todo blanco «se mide» en este rectángulo; con `measured: false` ninguno responde (blanco que no existe).
export const TARGET_RECT = { x: 20, y: 120, width: 200, height: 60 };

export function mockTargetMeasure(measured = true) {
  View.prototype.measureInWindow = measured
    ? (callback) => callback(TARGET_RECT.x, TARGET_RECT.y, TARGET_RECT.width, TARGET_RECT.height)
    : jest.fn();
}

export async function renderWithTutorial(ui, { services, renderMascot, measured = true } = {}) {
  mockTargetMeasure(measured);
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <AppThemeProvider>
        <ServicesProvider services={services}>
          <FeedbackProvider>
            <RemoteConfigProvider userId="u1">
              <TutorialProvider renderMascot={renderMascot}>{ui}</TutorialProvider>
            </RemoteConfigProvider>
          </FeedbackProvider>
        </ServicesProvider>
      </AppThemeProvider>
    </SafeAreaProvider>,
  );
}
