# Guía de uso de Origins

[Índice](README.md) · [Instalar o abrir la demo](../README.md) · [Configurar los servicios](CONFIGURACION.md)

La demo permite explorar una familia de ejemplo. Para probar envíos, entrevistas con IA y cambios en el árbol, conecta la API e inicia sesión con una cuenta de prueba. Usa historias ficticias mientras esté pendiente la [validación de publicación](SEGURIDAD-FASE-4.md).

## Elegir si quieres usar IA

Puedes grabar en **Escuchar** sin IA. Para el análisis, abre **Ajustes → Privacidad y permisos** y revisa qué se comparte. Si das permiso al intentar enviar un archivo, vuelve a iniciar la acción. El [envío automático](PRIVACIDAD.md) empieza desactivado y se configura por separado en **Inteligencia artificial**.

## Guardar y revisar un recuerdo

1. En **Grabar**, elige **Escuchar** para una conversación libre. Pulsa **Grabar** y permite el acceso al micrófono. También puedes elegir **Importar audio** si ya tienes un archivo.
2. Prueba con una frase corta, por ejemplo «Mi madre, Clara Ruiz, vivía en León en 1972». Marca un hito para volver a ese punto y termina la grabación.
3. En **Resumen de conversación**, guarda un título que te ayude a encontrarla. Si el envío es manual y quieres analizarla, pulsa **Enviar para procesar con IA**. Mantén la aplicación abierta hasta que termine la subida.
4. Abre **Recuerdos** y reproduce el fragmento. Cuando termine el análisis, revisa **Transcripción**. Asigna cada etiqueta de hablante a la ficha correcta si puedes reconocer la voz. La lista de participantes por sí sola no determina quién habló.
5. Contrasta los datos propuestos con el audio. En el ejemplo, la frase indica dónde vivía Clara en 1972. Para identificar a su hijo o hija hace falta saber quién dijo «mi madre».

**Entrevistar** permite responder por turnos o hablar en directo. En directo el audio se envía a OpenAI durante la conversación, incluso si prefieres enviar los recuerdos manualmente después. Si se interrumpe, pulsa **Guardar lo grabado** antes de cerrar. Consulta las [diferencias entre modalidades](CONFIGURACION.md#ia-audio-y-documentos).

## Consultar documentos y fuentes

En **Archivo IA → Añadir documento u objeto**, selecciona un archivo de hasta 20 MB. Consulta los [formatos admitidos](CONFIGURACION.md#documentos-y-manuscritos). Un vídeo MP4 se conserva sin transcripción.

Prueba a preguntar «¿Qué documentos tenemos?» en **Archivo IA**. Abre la fuente de una respuesta y compara nombres, lugares y fechas con el original. Si dos fuentes discrepan, conserva ambas referencias y deja pendiente el dato dudoso.

## Explorar y completar la familia

- En **Ajustes → Mi lugar en el árbol**, elige la ficha que te representa. Si falla la actualización de Familia, pulsa **Volver a actualizar**.
- **Buscar persona → Centrar** desplaza el mapa hasta una ficha. **Ver desde aquí** muestra los parentescos desde esa persona sin cambiar tu ficha. Para regresar, pulsa **Volver a mí** o **Vista inicial**.
- **Familia → Editar → Editar con voz** permite escribir o dictar vínculos. Si el árbol está vacío, crea primero tu ficha. Comprueba quién habla y revisa la vista previa antes de pulsar **Aplicar cambios**. El dictado sirve para editar el árbol y no se guarda como recuerdo.
- **Familia → Editar → Revisar vínculos familiares** permite comprobar los parentescos propuestos a partir de las transcripciones. Abre **Ver fragmento** para comprobar cada cita, en especial si hay personas con el mismo nombre. Elige **Añadir al árbol** o **Descartar**. Puedes salir mientras el servidor termina el análisis.

Si corriges una transcripción, revisa las propuestas que quieras conservar antes de pulsar **Analizar transcripciones**. Un análisis nuevo sustituye las propuestas pendientes.

## Antes de cambiar de teléfono

1. Termina las entrevistas abiertas. Los borradores quedan fuera de la copia.
2. En **Ajustes → Archivo y copias → Sincronización**, revisa la cantidad y duración de los audios pendientes. Puedes escuchar cada uno y seleccionar cuáles enviar para procesar con IA. **Sincronizar ahora** actualiza la biblioteca sin enviarlos. Si se interrumpe un lote, revisa los pendientes antes de reintentar.
3. Pulsa **Crear copia cifrada** y escribe dos veces una frase de al menos 16 caracteres. Guarda la contraseña por separado. El ZIP incluye todos los audios pendientes de este dispositivo y la biblioteca permitida, independientemente de la selección de envío. El JSON por separado solo contiene datos.
4. Guarda la copia fuera de la aplicación y ábrela antes de desinstalar. Si cancelaste la descarga o cerraste el diálogo sin guardar, repite la exportación. Si está cifrada, extrae primero `Origins.zip` con un lector ZIP AES. Comprueba `inventario.json` y reproduce una grabación. La exportación permite consultar los archivos, sin reimportación automática.

Consulta [qué se recupera al reinstalar](SEGURIDAD-FASE-2.md) y cómo [verificar un legado familiar](CONFIGURACION.md).

## Resolver problemas

| Síntoma | Qué comprobar |
| --- | --- |
| Aparece la familia de ejemplo | Revisa la URL de la API y desactiva el modo demo en [la configuración local](../README.md#conectar-la-aplicación-a-una-api-local). Reinicia Expo. |
| El teléfono no conecta | Usa la [IP privada del ordenador](CONFIGURACION.md#probar-en-un-teléfono) en desarrollo. En una compilación de distribución se requiere HTTPS. |
| No llega el código de registro | Comprueba la dirección, la carpeta de correo no deseado y el [remitente del servidor](CONFIGURACION.md#cuentas-y-recuperación). |
| El audio solo está en este dispositivo | Revisa la conexión y la preferencia de envío. Envíalo manualmente desde el recuerdo si quieres procesarlo. Conserva la copia local hasta verificar la subida. |
| El audio está en cola | Comprueba que la API sigue abierta y que `/health` indica `aiConfigured: true`. Si aparece un límite de IA, consulta la hora de reintento en UTC. |
| El análisis ha fallado | Revisa el aviso, los permisos de los proveedores y la instalación de FFmpeg. Reintenta desde el elemento original para evitar duplicados. |
| Faltan originales en la copia | Comprueba las exclusiones, los permisos y si hay audios pendientes en otro dispositivo. Para más de 4 GB, exporta el JSON y descarga los originales por separado. |
