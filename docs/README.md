# Documentación de Origins

Para instalar la aplicación o probar la demo, empieza por el [README del proyecto](../README.md).

| Necesito… | Guía |
| --- | --- |
| Grabar, contrastar citas, revisar parentescos o resolver problemas | [Guía de uso](USO.md) |
| Cambiar de teléfono o revisar la protección de datos | [Almacenamiento móvil](SEGURIDAD-FASE-2.md), [inventario](SEGURIDAD-INVENTARIO-MOVIL.md) y [seguridad del servidor](SEGURIDAD-FASE-3.md) |
| Revisar el consentimiento, la política y la baja | [Privacidad](PRIVACIDAD.md) |
| Preparar la API y los clientes de prueba | [Preproducción](PREPRODUCCION.md) |
| Configurar cuentas, móvil, web o servidor | [Configuración y uso](CONFIGURACION.md) |
| Entender dónde se guardan los datos y cómo se procesan | [Arquitectura](ARQUITECTURA.md) |
| Consultar los prototipos y recursos gráficos originales | [Archivo de diseño](archivo-diseno/README.md) |
| Elegir modelos, revisar el consumo o estimar un presupuesto | [IA y costes](AUDITORIA-IA-ORIGINS.md) |
| Comprobar una versión antes de publicarla | [Validación](VALIDACION.md) |
| Revisar la seguridad de iOS, Android y el servidor | [Auditoría móvil](AUDITORIA-SEGURIDAD-MOVIL.md), [plan de corrección](PLAN-SEGURIDAD-MOVIL.md) y [validación de publicación](SEGURIDAD-FASE-4.md) |
| Consultar la segunda auditoría y sus regresiones | [Informe de la versión 0.2.0](AUDITORIA-2.md) |
| Consultar el archivo mientras grabo | [Consultas durante la grabación](PLAN-OYE-ORIGINS.md) |

## Estado del proyecto

**Publicación móvil bloqueada** según la [revisión de la versión 0.3.0](SEGURIDAD-FASE-4.md). Usa datos ficticios en las pruebas internas.

Este resumen describe el código del repositorio. La versión instalada en cada entorno puede variar.

- **Archivo familiar.** Grabación, entrevistas, importación de audio y documentos, transcripción, identificación manual de voces y consultas con fuentes. Las correcciones conservan la lectura inicial cuando está disponible.
- **Familia.** Edición manual, dictado y vista previa en directo. Cada pareja tiene su propio estado. El árbol permite revisar identidades, filiaciones, conexiones y fichas compartidas.
- **Cuenta y ajustes.** Registro y recuperación por correo, perfil, sesiones, privacidad, preferencias de grabación, IA y árbol, sincronización y exportación. La apariencia, la accesibilidad y las notificaciones se guardan en el dispositivo.

## Qué queda por validar

| Área | Siguiente comprobación |
| --- | --- |
| Accesibilidad | Completar los recorridos con personas mayores, VoiceOver y TalkBack en dispositivos físicos. |
| Móvil | Probar grabaciones largas, interrupciones, bloqueo de pantalla y recordatorios locales. |
| IA | [Contrastar las fuentes con dos revisores](VALIDACION.md) y conciliar el consumo con las facturas. |
| Voz | [Validar la captura compartida](FASE-0-AUDIO-COMPARTIDO.md) antes de ampliar el piloto por botón. La activación manos libres sigue en estudio. |

La investigación automática y el reconocimiento de voces entre sesiones usan datos simulados en la pantalla de pruebas. Google permanece oculto por defecto.

La [revisión de IMG_3795](REVISION-IMG-3795.md) conserva un caso histórico de comprobación de citas. Sus resultados corresponden a la copia analizada.
