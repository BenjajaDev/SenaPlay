import { View } from 'react-native';
import { useTutorialTarget } from './TutorialProvider';

/**
 * Envuelve un elemento para que el tutorial pueda resaltarlo:
 *
 *   <TutorialTarget id="memory.board" style={styles.board}>…</TutorialTarget>
 *
 * Es un View normal (sin efecto visual). `collapsable={false}` evita que
 * Android lo elimine del árbol nativo y `measureInWindow` devuelva ceros.
 * Sin provider (o con el tutorial apagado) no cambia nada.
 */
export default function TutorialTarget({ id, children, style }) {
  const target = useTutorialTarget(id);
  return (
    <View ref={target.ref} onLayout={target.onLayout} collapsable={false} style={style}>
      {children}
    </View>
  );
}
