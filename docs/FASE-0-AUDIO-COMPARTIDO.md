# Pruebas de captura compartida

[Volver a las consultas por voz](PLAN-OYE-ORIGINS.md)

El laboratorio comprueba si es posible grabar y analizar una misma señal. La prueba con Chrome y audio sintético cubre una parte del recorrido. La validación en teléfonos físicos sigue abierta.

## Qué se está probando

El modo Escuchar habitual usa la grabadora de Expo. Si el usuario activa las consultas por voz, el [capturador compartido](../apps/mobile/src/lib/listen-audio.ts) usa un único flujo en un iframe o WebView. El grabador principal conserva la conversación y otro grabador temporal obtiene la pregunta de ese mismo flujo. El [control de consultas](../apps/mobile/src/state/useListenVoice.tsx) coordina el envío y la reproducción.

La [prueba aislada](../scripts/audio-probe/) permite cambiar el nombre comercial y la invocación. Son etiquetas de presentación. El análisis de señal con `AnalyserNode` no detecta palabras de activación.

## Matriz de validación

| Prueba | Chrome de escritorio | iOS físico | Android físico |
|---|---|---|---|
| Una apertura, grabación y análisis simultáneos | Superada con fuente sintética | Pendiente | Pendiente |
| Diez respuestas durante la captura, orden y reloj | Superada con tonos | Pendiente | Pendiente |
| Pérdida y vuelta de red, fallo del analizador, pausa y cierre | Superada en simulación | Pendiente | Pendiente |
| Altavoz, voz solapada y eco acústico | Pendiente con micrófono real | Pendiente | Pendiente |
| Auriculares, Bluetooth y cambios de ruta | Pendiente | Pendiente | Pendiente |
| Segundo plano, bloqueo e interrupciones del sistema | Pendiente | Pendiente | Pendiente |
| Integración con el archivo y los hitos de Escuchar | Comprobada con micrófono simulado | Pendiente | Pendiente |

Una prueba en navegador móvil solo cubre la ruta web. Registra por separado los resultados de las compilaciones nativas.

## Repetir la prueba automática

Desde la raíz, con Node, FFmpeg, Chrome y playwright-core disponible en el proyecto o en la ruta indicada por M0_TOOLS, ejecutar `node scripts/check-audio-probe.mjs`. Sigue el mismo mecanismo de resolución que `scripts/check-live-web.mts`. Utiliza un servidor temporal en localhost, un micrófono de archivo, salida silenciada y ningún servicio de voz. Borra los archivos de prueba al terminar.

En la ejecución de referencia el archivo decodificado duró 10,50 s. FFmpeg decodificó todo el archivo y el verificador identificó las diez señales de entrada de 700 ms una vez cada una. Comenzaron 20 ms después de su posición nominal. Las diez marcas de respuesta quedaron dentro de sus intervalos. La diferencia entre los relojes de reproducción y grabación varió 3 ms, sin medir la latencia física del altavoz. Se observaron 199 lecturas con señal.

La prueba analiza ventanas de 20 ms. Exige una frecuencia dominante por marca, tolera 120 ms en el inicio y 60 ms en la duración, y rechaza variaciones de reloj de 100 ms o más. Busca por separado el tono de salida de 1700 Hz. No se detectó mezcla digital sostenida por encima del umbral de 0,01 durante al menos 40 ms. Esto no descarta eco acústico. Una segunda toma fuerza un fallo al crear el analizador, cancela una respuesta al pausar y comprueba que se genera un archivo con datos.

## Protocolo para cerrar la fase

1. Servir únicamente `scripts/audio-probe/` en localhost o HTTPS. Usar material ficticio con permiso y anotar equipo, sistema, navegador o compilación y ruta de audio. No guardar conversaciones familiares en el laboratorio.
2. Leer diez frases numeradas y diferentes, pulsando «Respuesta» durante cada una. Incluir una frase simultánea al tono y un tramo de silencio. Reproducir la toma completa y cotejar cada frase y marca con el original. Separar las pruebas con altavoz, auriculares y Bluetooth.
3. Repetir cambiando la ruta a mitad de una frase, desconectando la red, pausando en plena respuesta y cerrando otra toma durante la reproducción. Comprobar que se libera el micrófono y que los hitos excluyen las pausas.
4. Cambiar de aplicación, bloquear y desbloquear, y provocar una interrupción de audio. Registrar si se suspende la captura. El asistente debe callarse al salir y no retomar una consulta antigua. Comparar con el comportamiento de Escuchar sin asistente en el mismo equipo.
5. Conservar en la matriz el número de frases completas, repeticiones, desviación de las marcas y presencia de eco. Si la voz humana y el asistente se solapan, conservar el original y marcar el intervalo para revisión. No borrar automáticamente segmentos completos.
6. Repetir en compilaciones nativas con el mecanismo de captura seleccionado. Bloquear la integración de voz en cualquier plataforma que pierda frases, altere hitos o comprometa el guardado. Las consultas de texto pueden avanzar por separado.
