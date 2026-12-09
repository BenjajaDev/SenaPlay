import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import CameraLayout, { CameraButton } from './CameraLayout';
import { IaBanner, useSignRecognition } from './signCamera';
import { emitTutorialEvent, useTutorial } from '../../tutorial/presentation/TutorialProvider';
import TutorialTarget from '../../tutorial/presentation/TutorialTarget';
import { cameraAlpha, cameraColors } from '../../../shared/theme/tokens/colors';
import { poppins } from '../../../shared/theme/fonts';

// Señas que hoy tiene entrenadas el modelo dinámico (el exportado por
// training/select_model.py; la TCN legada solo conoce un subconjunto). Solo
// informativo: el modelo igual devuelve su mejor intento con cualquier seña.
const SEÑAS_ENTRENADAS = [
  'Alergia', 'Dolor', 'G', 'J', 'Mi', 'Mucho', 'Nombre', 'Presento', 'S', 'Tengo', 'X', 'Yo', 'Z',
];

/**
 * Monitoreo del modelo de señas DINÁMICAS (TCN, con movimiento): graba un
 * clip corto de la cámara y lo sube al servidor, que lo procesa con el mismo
 * pipeline que generó el dataset de entrenamiento.
 *
 * A diferencia de las otras pantallas de cámara, esto no es un juego con
 * objetivo — es una herramienta para ir probando el modelo a medida que se
 * agregan más señas/signantes, así que no compara contra una seña objetivo.
 */
export default function DynamicSignMonitorScreen({ onBack }) {
  // El tutorial avanza cuando termina la grabación, salga bien o mal: no depende de que
  // el servidor responda ni de que el visor pueda grabar en este teléfono.
  const recog = useSignRecognition({ alTerminarGrabacion: () => emitTutorialEvent('dynamic.recorded') });
  useTutorial('game.dynamicMonitor', { autoStart: Boolean(recog.permisoCamara?.granted) });
  const { iaResultado, iaEstado, grabando, activarModoLibre, iniciarGrabacion } = recog;

  useEffect(() => {
    if (recog.permisoCamara && !recog.permisoCamara.granted && recog.permisoCamara.canAskAgain) {
      recog.pedirPermisoCamara();
    }
  }, [recog.permisoCamara, recog.pedirPermisoCamara]);

  useEffect(() => {
    activarModoLibre();
  }, [activarModoLibre]);

  const procesando = iaEstado === 'procesando';

  const ocupado = grabando || procesando;

  return (
    <CameraLayout
      title="Señas dinámicas (beta)"
      tutorialId="game.dynamicMonitor"
      onBack={onBack}
      recog={recog}
      overlay={
        <TutorialTarget id="dynamic.signs" style={propios.avisoBox}>
          <Text style={propios.avisoTexto}>Señas que reconoce: {SEÑAS_ENTRENADAS.join(', ')}</Text>
        </TutorialTarget>
      }
    >
      <TutorialTarget id="dynamic.result">
        <IaBanner recog={recog} textoInactivo="Graba una seña con movimiento para probarla" />
      </TutorialTarget>

      {iaResultado && typeof iaResultado.ratioConMano === 'number' ? (
        <Text style={propios.diagnostico}>
          {iaResultado.framesProcesados} frames · {Math.round(iaResultado.ratioConMano * 100)}% con mano detectada
        </Text>
      ) : null}

      <TutorialTarget id="dynamic.record">
        <CameraButton
          label={grabando ? 'Grabando…' : procesando ? 'Procesando…' : 'Grabar seña'}
          icon="radio-button-on"
          variant="danger"
          busy={ocupado}
          onPress={iniciarGrabacion}
          accessibilityLabel={grabando ? 'Grabando seña' : procesando ? 'Procesando seña' : 'Grabar seña'}
        />
      </TutorialTarget>
    </CameraLayout>
  );
}

const propios = StyleSheet.create({
  // Dentro del visor, arriba y a todo el ancho: el texto no se corta.
  avisoBox: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    alignItems: 'center',
    backgroundColor: cameraAlpha('stage', 0.82),
    borderWidth: 1,
    borderColor: cameraAlpha('warning', 0.6),
    borderRadius: 12,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  avisoTexto: {
    color: cameraColors.warning,
    fontSize: 12,
    fontFamily: poppins(600),
    textAlign: 'center',
  },
  diagnostico: {
    color: cameraColors.textMuted,
    fontSize: 12,
    textAlign: 'center',
  },
});
