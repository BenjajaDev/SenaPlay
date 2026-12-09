import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import useReducedMotion from '../core/a11y/useReducedMotion';
import { useServices } from '../core/di/ServicesProvider';
import { APP_EVENTS } from '../core/events/EventBus';
import { useSession } from '../features/auth/presentation/SessionProvider';
import CameraTranslationScreen from '../features/camera/presentation/CameraTranslationScreen';
import DynamicSignMonitorScreen from '../features/camera/presentation/DynamicSignMonitorScreen';
import SignPracticeScreen from '../features/camera/presentation/SignPracticeScreen';
import SpellingGameScreen from '../features/camera/presentation/SpellingGameScreen';
import DictionaryTabScreen from '../features/dictionary/presentation/DictionaryTabScreen';
import GamesTabScreen, { GAMES } from '../features/games/presentation/GamesTabScreen';
import MemoryGameScreen from '../features/games/presentation/MemoryGameScreen';
import QuickQuizGameScreen from '../features/games/presentation/QuickQuizGameScreen';
import { useCatalog } from '../features/levels/presentation/CatalogContext';
import LevelSessionScreen from '../features/levels/presentation/LevelSessionScreen';
import LevelsTabScreen from '../features/levels/presentation/LevelsTabScreen';
import { exerciseKey } from '../features/levels/domain/exerciseRotation';
import ProfileActionsModal from '../features/profile/presentation/ProfileActionsModal';
import ProfileTabScreen from '../features/profile/presentation/ProfileTabScreen';
import { describeAnswer } from '../features/progress/domain/mistakes';
import ProgressTabScreen from '../features/progress/presentation/ProgressTabScreen';
import useUserProgress from '../features/progress/presentation/useUserProgress';
import AnnouncementBanner from '../features/remoteConfig/presentation/AnnouncementBanner';
import { useRemoteConfig } from '../features/remoteConfig/presentation/RemoteConfigProvider';
import { ONBOARDING_ID } from '../features/tutorial/domain/tutorialScripts';
import OnboardingScreen from '../features/tutorial/presentation/OnboardingScreen';
import { useTutorial } from '../features/tutorial/presentation/TutorialProvider';
import VideosTabScreen from '../features/videos/presentation/VideosTabScreen';
import { AppText, useFeedback } from '../shared/ui';
import FadeInView from '../shared/ui/motion/FadeInView';
import { useAppTheme } from '../shared/theme/ThemeProvider';
import AppBottomNav from './navigation/AppBottomNav';

// Juegos que usan la cámara: se montan a pantalla completa, fuera del contenedor
// con insets, porque el visor ocupa todo y gestiona sus propios márgenes.
const CAMERA_GAMES = {
  practice: SignPracticeScreen,
  spelling: SpellingGameScreen,
  'camera-translation': CameraTranslationScreen,
  'dynamic-monitor': DynamicSignMonitorScreen,
};

const TAB_TITLES = {
  levels: 'Niveles',
  dictionary: 'Diccionario',
  videos: 'Videos',
  games: 'Juegos',
  progress: 'Progreso',
  profile: 'Perfil',
};

/**
 * Shell principal (usuario autenticado): cabecera, contenido de la pestaña
 * activa, juegos/niveles a pantalla completa y barra inferior.
 *
 * Navegación por estado: activeTab / activeGame / activeLevelId. El
 * contenido se monta en FadeInView con una key por destino, lo que da una
 * transición suave al cambiar de pestaña o entrar/salir de un nivel.
 */
export default function MainAppScreen() {
  const { events } = useServices();
  // «Nuevo participante» (modo feria): se monta todo de nuevo, así no queda nada de
  // la persona anterior (pestaña, juego o nivel abierto, menús, búsquedas) y la
  // bienvenida arranca sola porque el tutorial ya se reinició.
  const [participant, setParticipant] = useState(0);
  useEffect(() => events.on(APP_EVENTS.PARTICIPANT_STARTED, () => setParticipant((n) => n + 1)), [events]);
  return <MainAppContent key={participant} />;
}

function MainAppContent() {
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { auth, events, mistakes } = useServices();
  const { user, refreshUser } = useSession();
  const { getLevelById, loading: catalogLoading } = useCatalog();
  const { isEnabled } = useRemoteConfig();
  const { confirm, notify } = useFeedback();
  // Bienvenida de la primera vez (o tras «Nuevo participante»); respeta `tutorial.enabled`.
  const onboarding = useTutorial(ONBOARDING_ID, { autoStart: true });
  const { levelProgress, stats, lives, isLoaded: progressLoaded } = useUserProgress(user?.id);

  const [activeTab, setActiveTab] = useState('levels');
  const [activeLevelId, setActiveLevelId] = useState(null);
  const [activeGame, setActiveGame] = useState(null);
  const [isProfileMenuVisible, setIsProfileMenuVisible] = useState(false);
  const [editTrigger, setEditTrigger] = useState(0);
  const [focusKeys, setFocusKeys] = useState([]);
  const scrollRef = useRef(null);
  const reducedMotion = useReducedMotion();
  const scrollToTop = useCallback(
    () => scrollRef.current?.scrollTo({ y: 0, animated: !reducedMotion }),
    [reducedMotion],
  );
  // Todas las pestañas comparten el ScrollView: sin esto, la nueva se abría a
  // la altura en que había quedado la anterior. Sin animación: es un cambio
  // de contexto, no un desplazamiento dentro de la misma pantalla.
  const changeTab = useCallback((tab) => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setActiveTab(tab);
  }, []);
  const [frequentMistakes, setFrequentMistakes] = useState(null);

  // Al abrir Progreso se leen los errores frecuentes (locales, al instante) y
  // se reintenta enviar los que quedaron en cola sin conexión.
  useEffect(() => {
    if (activeTab !== 'progress' || !user?.id) return undefined;
    let mounted = true;
    mistakes.getFrequent(user.id, { limit: 5 }).then((list) => mounted && setFrequentMistakes(list));
    mistakes.flush(user.id);
    return () => {
      mounted = false;
    };
  }, [activeTab, user?.id, mistakes]);

  // Si una pestaña se desactiva remotamente mientras está abierta, volver a Niveles.
  useEffect(() => {
    if (activeTab === 'videos' && !isEnabled('videos.enabled')) setActiveTab('levels');
  }, [activeTab, isEnabled]);

  // Igual con los juegos: si el panel apaga el que está abierto, se cierra y se avisa.
  useEffect(() => {
    const game = GAMES.find((item) => item.id === activeGame);
    if (game?.flag && !isEnabled(game.flag)) {
      setActiveGame(null);
      notify({ tone: 'info', title: 'Juego no disponible', message: `«${game.title}» se desactivó por ahora.` });
    }
  }, [activeGame, isEnabled, notify]);

  const closeLevel = () => setActiveLevelId(null);
  const closeGame = () => setActiveGame(null);

  const openLevel = (levelId) => {
    if (lives.config.mode === 'pool' && lives.available <= 0) {
      notify({
        tone: 'warning',
        title: 'Sin vidas por ahora',
        message: 'Tus vidas se están recargando. Mientras, repasa el diccionario.',
      });
      return;
    }
    // Los ejercicios que más le cuestan en este nivel entran primero al sorteo.
    mistakes
      .focusKeys(user?.id, levelId)
      .catch(() => [])
      .then((keys) => {
        setFocusKeys(keys);
        setActiveLevelId(levelId);
      });
  };

  const handleMistake = ({ exercise, answer, gameOver }) => {
    mistakes.record(user?.id, {
      levelId: activeLevelId,
      exerciseKey: exerciseKey(exercise),
      type: exercise?.type,
      title: exercise?.title,
      sign: exercise?.sign || exercise?.signs?.join(' ') || null,
      // En «emparejar» la respuesta son ids internos de cartas: no se guarda.
      given: exercise?.type === 'matching' ? null : describeAnswer(answer),
      gameOver,
    });
  };

  const handleLogout = async () => {
    setIsProfileMenuVisible(false);
    try {
      await confirm({
        title: '¿Cerrar sesión?',
        message: 'Tu progreso queda guardado en este dispositivo. Tendrás que ingresar de nuevo.',
        tone: 'danger',
        icon: 'log-out-outline',
        confirmLabel: 'Cerrar sesión',
        onConfirm: async () => {
          const result = await auth.signOut();
          if (!result.ok) throw new Error(result.error);
        },
      });
    } catch (error) {
      notify({ tone: 'danger', title: 'No se pudo cerrar sesión', message: error.message });
    }
  };

  // La sesión informa el resultado al terminar (antes de la celebración);
  // useUserProgress escucha LEVEL_COMPLETED (Observer) y lo persiste.
  const handleLevelComplete = (result) => {
    events.emit(APP_EVENTS.LEVEL_COMPLETED, { result, nextLevel: getLevelById(result.levelId + 1) });
  };

  const renderContent = () => {
    if (activeLevelId) {
      const level = getLevelById(activeLevelId);
      if (!level) return null;
      return (
        <LevelSessionScreen
          level={level}
          startingLives={lives.available}
          rotateExercises
          focusKeys={focusKeys}
          onMistake={handleMistake}
          onBack={closeLevel}
          onComplete={handleLevelComplete}
          onLifeLost={() => events.emit(APP_EVENTS.LIFE_LOST, { amount: 1 })}
        />
      );
    }

    if (CAMERA_GAMES[activeGame]) return null; // se montan aparte, a pantalla completa
    if (activeGame === 'memory') return <MemoryGameScreen onBack={closeGame} />;
    if (activeGame === 'quiz') return <QuickQuizGameScreen onBack={closeGame} />;
    if (activeTab === 'dictionary') return <DictionaryTabScreen />;
    if (activeTab === 'videos') return <VideosTabScreen onScrollToTop={scrollToTop} />;
    if (activeTab === 'games') return <GamesTabScreen onOpenGame={setActiveGame} />;
    if (activeTab === 'progress') {
      return (
        <ProgressTabScreen
          levelProgress={levelProgress}
          userStats={stats}
          isLoading={!progressLoaded}
          frequentMistakes={frequentMistakes}
          onOpenLevel={(levelId) => {
            changeTab('levels');
            openLevel(levelId);
          }}
        />
      );
    }
    if (activeTab === 'profile') {
      return (
        <ProfileTabScreen user={user} onLogout={handleLogout} onRefreshUser={refreshUser} editTrigger={editTrigger} />
      );
    }
    return (
      <LevelsTabScreen
        levelProgress={levelProgress}
        onOpenLevel={openLevel}
        isLoading={catalogLoading && !progressLoaded}
        lives={lives}
      />
    );
  };

  // Los niveles y la memoria manejan su propio scroll (encabezado y botón
  // de verificar fijos); el diccionario es una FlatList virtualizada que no
  // debe anidarse en el ScrollView general.
  const usesFixedLayout = activeGame === 'memory' || Boolean(activeLevelId);
  const isDictionaryTab = activeTab === 'dictionary' && !activeGame && !activeLevelId;
  const showChrome = !activeGame && !activeLevelId;
  const contentKey = activeLevelId ? `level-${activeLevelId}` : activeGame || activeTab;
  const avatarUrl = user?.user_metadata?.avatar_url;

  return (
    <>
      {/* View plano, NO SafeAreaView: los insets se aplican una sola vez, a
          mano, en el header / el contenido / la barra inferior. */}
      <View style={styles.screen}>
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
        {showChrome ? (
          <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
            <View>
              <AppText variant="title" accessibilityRole="header">
                {TAB_TITLES[activeTab]}
              </AppText>
              <AppText variant="label" tone="brand">
                SeñaPlay
              </AppText>
            </View>
            <Pressable
              onPress={() => setIsProfileMenuVisible((prev) => !prev)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Abrir menú de perfil"
              style={styles.profileTrigger}
            >
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={styles.avatar} />
              ) : (
                <Ionicons name="person-circle-outline" size={36} color={theme.colors.textSecondary} />
              )}
            </Pressable>
          </View>
        ) : null}

        {/* Fijo bajo la cabecera (fuera del scroll) y en todas las pestañas,
            incluido el Diccionario: un aviso nuevo se ve apenas llega. */}
        {showChrome ? <AnnouncementBanner style={styles.banner} /> : null}

        {usesFixedLayout ? (
          <View style={[styles.content, styles.flex, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
            <FadeInView key={contentKey} style={styles.flex}>
              {renderContent()}
            </FadeInView>
          </View>
        ) : isDictionaryTab ? (
          <View style={[styles.content, styles.flex, { paddingBottom: 0 }]}>
            <FadeInView key={contentKey} style={styles.flex}>
              {renderContent()}
            </FadeInView>
          </View>
        ) : (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={[
              styles.content,
              activeGame ? { flexGrow: 1, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 } : null,
            ]}
            showsVerticalScrollIndicator={false}
          >
            <FadeInView key={contentKey}>{renderContent()}</FadeInView>
          </ScrollView>
        )}

        {showChrome ? <AppBottomNav activeTab={activeTab} onChangeTab={changeTab} isEnabled={isEnabled} /> : null}

        <ProfileActionsModal
          visible={isProfileMenuVisible && showChrome}
          onClose={() => setIsProfileMenuVisible(false)}
          onEditProfile={() => {
            changeTab('profile');
            setIsProfileMenuVisible(false);
            setEditTrigger((prev) => prev + 1);
          }}
          onLogout={handleLogout}
        />
      </View>

      {onboarding.active ? (
        <OnboardingScreen
          onChooseDestination={(destination) => {
            setActiveGame(null);
            setActiveLevelId(null);
            changeTab(destination);
          }}
        />
      ) : null}

      {CAMERA_GAMES[activeGame]
        ? (() => {
            const CameraGame = CAMERA_GAMES[activeGame];
            return (
              <View style={StyleSheet.absoluteFill}>
                <CameraGame onBack={closeGame} />
              </View>
            );
          })()
        : null}
    </>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.colors.background },
    flex: { flex: 1 },
    header: {
      backgroundColor: theme.colors.surface,
      paddingHorizontal: theme.spacing.lg + 2,
      paddingBottom: theme.spacing.md + 2,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    profileTrigger: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    avatar: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: theme.colors.primary },
    banner: { marginHorizontal: theme.spacing.lg, marginTop: theme.spacing.md, marginBottom: 0 },
    content: { paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.md + 2, paddingBottom: theme.spacing.xxl },
  });
}
