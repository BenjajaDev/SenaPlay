import { render } from '@testing-library/react-native';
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
export function makeServices({ initial = {}, flagRows = [], extra = {} } = {}) {
  const storage = memoryStorage(initial);
  const remoteConfig = {
    getCached: async () => null,
    fetch: async () => ({ configRows: [], flagRows, fetchedAt: 1, source: 'remote' }),
    subscribe: () => () => {},
  };
  return { storage, services: { events: createEventBus(), tutorial: createTutorialRepository({ storage }), remoteConfig, ...extra } };
}

export async function renderWithTutorial(ui, { services, renderMascot } = {}) {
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
