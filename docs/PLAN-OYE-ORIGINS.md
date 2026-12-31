# Consultar el archivo durante una grabación

[Índice](README.md) · [Pruebas de audio](FASE-0-AUDIO-COMPARTIDO.md)

En **Escuchar**, activa **Consultas con «Oye, Origins»** para iniciar consultas durante la grabación. El icono de interrogación muestra y oculta la ayuda sin cambiar el ajuste. Las fases 1 y 2 documentan opciones anteriores que se retiraron de la pantalla de grabación.

## Fase 0 · Captura compartida

La [prueba de laboratorio](FASE-0-AUDIO-COMPARTIDO.md) verificó el flujo con señales sintéticas. Queda por comprobar la continuidad del audio en teléfonos físicos, el eco y el cambio de auriculares.

## Fase 1 · Pregunta escrita (retirada)

Pulsa **Preguntar ahora** durante una grabación. La aplicación consulta la biblioteca disponible, muestra las referencias y permite seguir grabando. Prueba nombres repetidos, fechas contradictorias, preguntas sin respuesta y fuentes de acceso restringido.

**Validación local**. En Chrome con micrófono simulado se verificaron consulta, cita con minuto, hito, pausa, continuación, cierre y guardado. La consulta se calcula en memoria y se descarta al cerrar o pausar. Se omiten las piezas marcadas para excluir de perfiles y exportaciones. No se infiere quién pregunta a partir del titular de la cuenta. Las pruebas de archivo cubren los casos de cierre. Queda por probar la interfaz en móviles físicos.

## Fase 2 · Consultas por voz con un botón (retirada)

Inicia sesión con una cuenta real o de pruebas fuera de la demo. En Inicio, selecciona **Escuchar**, activa **Consultas por voz** antes de empezar y pulsa **Grabar**. Mantén la aplicación abierta, con permiso de micrófono y conexión. Pulsa **Preguntar por voz** para iniciar una sola pregunta. Termina con una pausa de unos 1,3 segundos tras detectar voz o pulsa **Enviar pregunta**. El límite es de 25 segundos. **Cancelar consulta** y **Detener voz** dejan la grabación en marcha. Para continuar en el modo habitual con las opciones de segundo plano de Expo, deja las consultas por voz desactivadas al empezar.

Se eligió transcripción puntual y lectura frente a una sesión Realtime por consulta. Así el archivo local conserva el control del texto y sus citas, sin transferir toda la biblioteca ni mantener una sesión de voz abierta. En una prueba sintética la transcripción tardó 471 ms y la lectura 1301 ms, sin contar la detección de silencio, la red del dispositivo ni la reproducción. Son mediciones de una muestra. No se ha medido una diferencia de coste o latencia frente a Realtime en condiciones equivalentes.

Los endpoints autenticados `/archive/voice/question` y `/archive/voice/read` requieren ElevenLabs en el servidor. El primero recibe la intervención activada y, en una petición separada, fragmentos de la charla cuando se autoriza el contexto de sesión. El segundo recibe el texto que se leerá. El audio completo, incluidas las consultas y el posible eco, sigue la preferencia de envío automático o manual para procesamiento posterior. Se conserva el original. Usar auriculares reduce la captación de la voz del asistente.

Los hitos y los intervalos de pregunta y reproducción se guardan juntos en un formato versionado. Los recuerdos sin consultas conservan el formato anterior. Actualizar servidor y worker antes del cliente. El worker separa palabras solapadas antes de extraer datos y descarta fragmentos mezclados cuando no puede distinguirlos. Se dejan 250 ms de margen antes y 450 ms después. En la ficha se pueden escuchar los intervalos. La exclusión depende de la precisión temporal de la transcripción y puede omitir voz humana simultánea.

**Pruebas realizadas.** Chrome con micrófono simulado y respuestas de prueba, diez consultas en una toma, fallo 503, cancelación, pausa, hito, guardado durante reproducción y verificación de marcas subidas. Por separado se validaron la transcripción y la lectura reales con datos ficticios y la extracción en SQLite con testimonios simulados. Las exportaciones de iOS y Android se generaron, pero faltan pruebas con teléfonos físicos, cambios de ruta y eco. Mantener el uso en primer plano y la activación opcional.

**Pendiente en dispositivos.** Completar diez consultas en una grabación, una sin conexión y otra interrumpida al guardar. Comprobar un único recuerdo, hitos correctos y ninguna afirmación atribuida a la familia por haberla pronunciado Origins. Revisar el resultado procesado además del audio.

## Criterios para las siguientes fases

- El asistente empieza desactivado. Explicar cuándo se usa el micrófono, qué datos se envían y que una respuesta hablada será audible para los presentes. Separar el permiso para consultar en directo de la preferencia de procesamiento posterior.
- La grabadora controla el micrófono y el reloj. Pausar detiene la consulta, la reproducción y la detección. Terminar cancela las tareas pendientes y guarda una sola vez. Volver de segundo plano no debe reactivar una consulta antigua.
- La grabación sigue disponible si no hay red, si el proveedor rechaza una petición o si el detector no es compatible. Nunca descartar el original para eliminar la voz del asistente.
- Limitar las consultas a la cuenta activa y a información permitida para compartir en voz alta. Una palabra de activación no identifica al hablante. Si hay dudas sobre permisos, pedir revisión en pantalla sin revelar el dato. No leer datos privados por defecto.
- Medir latencia, duración y errores sin registrar audio, nombres, preguntas ni respuestas en la telemetría.

## Fase 3 · Activación local con «Oye, Origins»

Selecciona **Escuchar → Consultas con «Oye, Origins»**, pulsa **Grabar** y elige qué puede consultar Origins. En cuanto veas **Grabando**, puedes preguntar directamente «Oye, Origins, ¿dónde nació Carmen?».

Durante la grabación, di la frase y formula una pregunta. Si no se oye una pregunta en unos cinco segundos, el asistente vuelve a esperar. Cada consulta admite hasta 25 segundos. El botón permite cancelar y la activación puede deshabilitarse durante la toma. Mantén la aplicación abierta en primer plano. Una conversación ruidosa o una pronunciación diferente pueden provocar errores.

### Activación y privacidad

- El detector compara el sonido con referencias incluidas en la app. Funciona en el dispositivo y no pide muestras de voz a la familia. Cualquier persona puede activarlo.
- La grabación empieza al abrir el micrófono. Durante las respuestas se bloquean nuevas activaciones. La detección de la frase es independiente del permiso para transcribir la charla.
- Las referencias contienen rasgos espectrales cuantizados. Para regenerarlas, ejecuta `node --import tsx scripts/build-wake-profiles.mts` en macOS con las voces españolas y FFmpeg. Si cambias `wakePhrase`, actualiza también las pronunciaciones del generador y las pruebas.

### Validación y límites

Se eligió un prototipo local sin clave adicional ni descarga de modelos. Se descartaron para este piloto [Porcupine](https://picovoice.ai/docs/quick-start/porcupine-web/) por la cuenta y clave necesarias, [openWakeWord](https://github.com/dscripka/openWakeWord#language-support) por el soporte de idiomas de sus modelos disponibles y [Vosk](https://alphacephei.com/vosk/models) por el tamaño del modelo de español y el coste de transcribir en continuo. La elección definitiva requiere medir consumo y precisión en dispositivos físicos.

- `node --import tsx scripts/check-wake-phrase.mts` prueba cinco voces a cinco velocidades. Con `WAKE_UNSEEN=1` se prueban tres voces ausentes de las referencias. Se detectaron 80 de 80 invocaciones y ninguna activación con los diálogos de prueba. Se usaron estos ejemplos sintéticos para ajustar el detector. Queda medir la precisión con voces reales.
- `CHECK_WAKE=1 node --import tsx scripts/check-live-web.mts` con la exportación local y Chromium configurado como en la fase 2. La prueba usa Chrome, voz de sistema, micrófono simulado y respuestas simuladas. Verifica inicio directo, frase distractora, invocación sin pregunta, pregunta seguida, dos repreguntas, reproducción, cierre por voz, consulta del contexto reciente, cierre por silencio, desactivación y guardado.
- Pendiente antes de una publicación general. Medir ruido, activaciones con diferentes personas, autonomía, eco y cambios de ruta en iOS y Android físicos. El piloto no funciona como asistente del sistema con la pantalla bloqueada.

**Cierre**. Objetivos iniciales propuestos para cada plataforma compatible, sujetos a validación con familias. Detectar al menos 45 de 50 invocaciones con varias voces, como máximo una activación falsa en dos horas de charla de prueba y cero envíos de audio al asistente antes de la activación. Medir consumo frente a Escuchar con el asistente apagado.

## Fase 4 · Repreguntas y contexto inmediato

Con las consultas por voz activadas, di «Oye, Origins, ¿quién es la madre de Alba?». Cuando aparezca **Puedes seguir preguntando**, prueba «¿Y dónde nació?», «¿Y cuándo?» y «¿De dónde lo sabes?». El asistente usa reglas en español para recuperar la persona, el acontecimiento y la fuente del último turno. No resuelve referencias arbitrarias.

Después de cada respuesta hay 350 ms de margen para el eco y seis segundos para empezar a hablar. La siguiente intervención se envía a ElevenLabs para transcribirla, incluso si es parte de la charla familiar. Si se reconoce como charla ordinaria, se cierra el diálogo sin responder. El detector puede equivocarse. Para cerrar antes de volver a la charla, di «Gracias, Origins» o pulsa **Cerrar conversación**. El nombre se obtiene de `wakePhrase`. El silencio, el cierre y una nueva invocación descartan el hilo sin detener la grabación.

### Contexto opcional de toda la sesión

Al pulsar **Grabar** con las consultas activas, elige **Usar conversación y archivo** solo si todos están de acuerdo. Para consultar únicamente el archivo, elige **Usar solo el archivo**. La autorización se pide en cada grabación.

Con contexto, la aplicación envía a ElevenLabs fragmentos de voz en primer plano cada 15 a 22 segundos y al invocar al asistente. Esto consume cuota aunque nadie pregunte. El audio de las preguntas y las respuestas del asistente se separa de la charla. Las pausas, el segundo plano y los turnos del asistente pueden dejar huecos. La transcripción de consulta se ordena por instante y se mantiene en memoria hasta desactivar el contexto o terminar la toma. El guardado del recuerdo sigue los ajustes habituales.

Prueba «¿Qué nos contó el abuelo al principio?», «¿Qué hemos dicho sobre Vera?», «¿Cuándo nació Vera?» y, tras un dato concreto, «¿Coincide esto con el archivo?». Las respuestas se construyen localmente a partir de citas y datos respaldados por fuentes. Si no hay evidencia suficiente, el asistente pide precisión o indica que no sabe. Las citas de la sesión no identifican al hablante. La transcripción puede contener errores y el asistente no interpreta cualquier formulación.

Las pruebas de [diálogo](../apps/server/test/voice-dialogue.test.ts) cubren repreguntas, fuentes, reinicio, opción desactivada y discrepancias entre la charla y el archivo. Queda validar en teléfonos físicos el eco y el comportamiento cuando varias personas hablan a la vez.

## Fase 5 · Acciones opcionales y despliegue

### Momentos destacados

Al procesar el audio, la IA elige hasta seis comienzos de historias. No hace falta activar las consultas por voz. Cada título debe aparecer en el fragmento correspondiente y el minuto se obtiene de la transcripción. En **Resumen → Momentos destacados**, pulsa un título para escuchar desde ese punto si se conserva el audio.

Para dar prioridad a una historia, activa las consultas y di «Oye, Origins, recuerda este momento». También se entiende «marca este momento». Usa «Deshaz la última marca» para retirarla. Las marcas se guardan aunque no se envíe el recuerdo a procesar. El límite es de 100 por grabación y las marcas separadas por menos de dos segundos cuentan como una.

El procesamiento da preferencia al último fragmento familiar que se estaba contando o terminó en los 30 segundos anteriores a la orden. Si no lo encuentra, conserva el instante marcado. Las marcas tienen prioridad sobre la selección automática y no se descartan por el límite de seis. Para el resumen se priorizan los datos de esos fragmentos sin cambiar su grado de certeza. La orden y la respuesta del asistente quedan fuera del análisis.

### Activación gradual

`EXPO_PUBLIC_LISTEN_PILOT` se lee al preparar el paquete de la aplicación. Sin configurar, el desarrollo permite probar todas las funciones y las compilaciones de producción no ofrecen consultas durante la grabación. En todos los casos la voz requiere que el usuario la active. La demo y las sesiones sin cuenta quedan fuera.

- `web=wake,ios=wake:10,android=off` habilita el control en web y para aproximadamente el 10 % de cuentas en iOS. Android queda sin consultas.
- Solo el nivel `wake` muestra el control. Los niveles anteriores `button` y `text` dejan las consultas desactivadas, igual que `off`. Grabar, marcar manualmente y las entrevistas siguen disponibles.
- Con una lista explícita, las plataformas omitidas y las cuentas fuera del porcentaje quedan sin asistente. El grupo se calcula localmente y de forma estable con el identificador de cuenta. La configuración es pública, no concede permisos en el servidor. Para cambiarla hay que distribuir una nueva versión del paquete.

### Validación y condiciones de publicación

Para reproducir el piloto en Chrome, exportar con `EXPO_PUBLIC_API_URL=https://localhost:39776 EXPO_PUBLIC_LISTEN_PILOT=web=wake npm run build:web` y ejecutar las dos variantes de la prueba de fase 3. Con micrófono y servicios simulados se verifican marca, deshacer por voz, nueva marca y coincidencia del instante guardado con el inicio de la petición. La variante con `CHECK_VOICE_UI=1` y sin `CHECK_WAKE` verifica la ayuda, desactiva la frase y comprueba la pausa, el reintento de guardado y la reproducción de un momento destacado.

Antes de habilitar cada plataforma en producción, registrar versión del sistema, modelo de dispositivo y motor de audio. Repetir tras cada cambio del motor.

- Grabar dos horas de la misma charla de prueba con y sin asistente. Comparar duración, cortes, marcas, presencia de voces del asistente en el resumen y citas del archivo.
- Probar llamadas, bloqueo, pérdida de conexión, auriculares y almacenamiento lleno. Verificar que se pueda recuperar el recuerdo y no se ejecuten acciones canceladas.
- Validar con VoiceOver y TalkBack los controles, el estado de escucha, el aviso de marca y el deshacer.
- Medir batería y coste por consulta con el consumo real de transcripción y lectura, incluidos reintentos y contexto reciente. Verificar con tráfico de prueba cuándo se envía audio y que no se envía el fragmento anterior sin consentimiento.

La validación en teléfonos físicos y la publicación siguen pendientes. Los resultados sintéticos no acreditan autonomía ni continuidad en dispositivos reales.
