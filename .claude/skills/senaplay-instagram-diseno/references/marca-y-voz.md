# Marca y voz de SeñaPlay en redes

## Qué es SeñaPlay (versión para redes)

> SeñaPlay es un espacio para **practicar** Lengua de Señas Chilena (LSCh): niveles cortos, juegos y cámara con IA para ejercitarla todos los días y fomentar su uso, a tu ritmo. Lo construimos junto a la comunidad sorda de Talca.

Es un espacio de **práctica**, no de aprendizaje. La persona ya tiene o busca contacto con la LSCh; SeñaPlay la ayuda a mantenerla en uso.

## Tono

- **Cercano:** tú, frases cortas, español de Chile neutro (sin modismos que excluyan).
- **Inclusivo:** las personas sordas protagonizan, no reciben «ayuda»; la LSCh es una lengua con su comunidad.
- **Lúdico:** verbos de acción y juego, sin infantilizar.
- **Honesto:** solo lo que la app hace hoy.

## Vocabulario

| Evita | Usa |
|---|---|
| aprender, aprende, aprendizaje, aprendiste | practicar, ejercitar, repasar, usar, jugar |
| enseñar, curso, clase, lección | nivel, práctica, juego, reto |
| traducir, traductor, intérprete | practicar con la cámara, la IA revisa tu seña |
| dominar, fluidez, 100 %, garantizado | ganar confianza, mantenerla en uso, a tu ritmo |
| lenguaje de señas | lengua de señas, LSCh |
| sordomudo (**prohibido**), hipoacúsico, sufre sordera, discapacitado | persona sorda, comunidad sorda, persona con discapacidad auditiva |
| «ayudar a los sordos» | junto a la comunidad sorda |

`scripts/reglas.mjs` marca como **error** «aprend…» y «sordomud…», y como **aviso** el resto de la columna izquierda.

## Qué se puede afirmar

Funciones que existen hoy en la app (`src/features/`):

| Se puede decir | Fuente |
|---|---|
| Niveles cortos y progresivos | `levels` |
| Juegos: memoria, quiz rápido y deletreo con cámara | `games`, `camera/SpellingGameScreen` |
| Práctica con cámara e IA (alfabeto manual y un primer grupo de señas) | `camera` |
| Diccionario y videos de señas grabados por el Club de Sordos de Talca | `dictionary`, `videos`, `docs/11` |
| Racha de días y progreso | `progress` |

Pide confirmación antes de afirmar: que la app está en una tienda, fechas de lanzamiento, cifras de usuarios, la precisión de la IA (las métricas de la tesis se citan exactas y con contexto, nunca redondeadas hacia arriba), alianzas o financiamiento. Nunca prometas: traducción de conversaciones, reconocer cualquier seña, certificaciones.

## Aviso de alcance (disclaimer)

SeñaPlay no sustituye a instituciones ni a intérpretes. Toda pieza que **presente el proyecto** o hable de la cámara con IA lo dice en el copy (la descripción), no en la imagen, con estas palabras o muy parecidas:

> SeñaPlay no reemplaza a ninguna institución ni a intérpretes de lengua de señas. Solo busca ayudar a cerrar un poco la brecha de comunicación.

- Va antes de la invitación a seguir el proyecto.
- Cuenta dentro de las 150 palabras del copy.
- Las piezas que muestran una sola función (por ejemplo, un juego) no lo necesitan, pero no deben decir nada que lo contradiga: ver «traducir» e «intérprete» en el vocabulario de arriba.

## Comunidad sorda de Talca

- Da crédito cuando se usa su material: «Videos del Club de Sordos de Talca».
- Fotos o videos de personas: solo con consentimiento escrito, rostro y manos sin tapar.
- Ninguna seña se publica sin que la valide la comunidad (ver SKILL.md §6).

## Estructura del copy (≤ 150 palabras)

1. **Gancho**: una línea que conecta con el día a día.
2. **Cuerpo**: dos a cuatro frases con qué, por qué y cómo se practica en SeñaPlay.
3. **Comunidad**, cuando aplique.
4. **Invitación a seguir el proyecto** (obligatoria): «Sigue el proyecto para enterarte de cada avance», «Síguenos y practica con nosotros».
5. **Hashtags**: de 3 a 6, en CamelCase para que los lectores de pantalla los lean bien: `#LSCh #LenguaDeSeñasChilena #SeñaPlay #ComunidadSorda #Talca #Inclusión`.

Emojis: máximo 3, al final de una frase, nunca reemplazando palabras (el lector de pantalla los lee en voz alta).

## Texto alternativo

- Empieza por lo que se ve, sin «Imagen de…». Ej.: «Fondo oscuro con un círculo morado. Texto: «…». Logo de SeñaPlay arriba a la derecha.»
- Transcribe literal todo el texto de la imagen.
- Si hay una seña, describe la configuración de la mano tal como aparece, sin inventar su significado más allá de lo validado.
- De una a tres frases.

## Ejemplos

| ✕ | ✓ |
|---|---|
| «Aprende lengua de señas en 5 minutos» | «Practica LSCh un ratito cada día» |
| «Nuestra IA traduce tus señas» | «Practica el alfabeto manual con la cámara» |
| «Ayudamos a los sordos de Talca» | «Lo construimos junto a la comunidad sorda de Talca» |
| «Domina el lenguaje de señas» | «Mantén la LSCh en uso, a tu ritmo» |
