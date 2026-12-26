# Pruebas de la versión 3.0.0

**Pruebas iniciales** · 26 de diciembre de 2026<br>
**Entorno** · Windows, Chromium 156.0.8078.4 con la extensión cargada desde carpeta, en perfiles temporales sin cuenta del usuario.

Las descargas y comprobaciones de la interfaz original se hicieron antes de retirar la lámpara y el tema claro. La sección «Revisión del panel oscuro» documenta las pruebas posteriores.

## Resultado de las pruebas reales

Se revisaron por separado 14 casos de prueba. Después se hicieron dos pasadas de descarga con la extensión, agrupando las pruebas por tipo de página. Cada pasada produjo **52 descargas**. La versión pública identifica los casos por número y omite los enlaces e identificadores de las publicaciones.

| N.º | Publicación comprobada | Archivo obtenido o contenido del lote | Descargas |
| ---: | --- | --- | ---: |
| 1 | Video | H.264 · 1080 × 1920 · 30 fps | 1 |
| 2 | Video | H.264 · 1920 × 1080 · 30 fps | 1 |
| 3 | Video | HEVC HDR · 2160 × 3840 · 60 fps | 1 |
| 4 | Video | HEVC · 3840 × 2160 · 60 fps | 1 |
| 5 | Video | H.264 · 1080 × 1920 · 30 fps | 1 |
| 6 | Video | HEVC · 1920 × 1080 · 30 fps | 1 |
| 7 | Video | H.264 · 1440 × 1080 · 30 fps | 1 |
| 8 | Video | H.264 · 1440 × 1080 · 30 fps | 1 |
| 9 | Galería | 7 JPEG, clip Live de la foto 7 en 960 × 720 y ZIP con 8 entradas | 9 |
| 10 | Perfil 1 → Video | Modal · H.264 · 1080 × 1920 · 30 fps | 1 |
| 11 | Video | H.264 · 720 × 1422 · 29,943 fps medios | 1 |
| 12 | Video | H.264 · 1080 × 1920 · 30 fps | 1 |
| 13 | Perfil 2 → Video | Modal · H.264 · 1080 × 1920 · 30 fps | 1 |
| 14 | Galería | 30 JPEG y ZIP con 30 entradas | 31 |

En los perfiles se comprobó que no apareciera el botón sin selección. En el navegador integrado se pulsó una tarjeta de cada autor y se registró la URL de su modal. El perfil de prueba de Chromium mostró intermitentemente un aviso de acceso y un error al cargar la cuadrícula. Se abrió allí la dirección real de cada modal, se pulsaron los controles de la extensión y se cotejó el autor con el de la página de detalle. La comprobación desde la cuadrícula hasta la descarga se dividió entre los dos navegadores.

## Cómo se validó cada archivo

- **12 videos y un clip Live.** FFprobe midió dimensiones, pistas, códec, duración y cuadros. FFmpeg decodificó el audio y el video completos a una salida nula. Los trece contenían audio AAC. El MD5 de cada archivo coincidió con el `file_hash` de la variante correspondiente. Ese cotejo sirve para identificar bytes y se complementó con SHA-256. El [caso HDR](INVESTIGACION.md) requirió cotejar además los identificadores de la variante.
- **37 imágenes.** Se confirmó JPEG por su contenido, se decodificó cada archivo con Pillow y se midieron sus dimensiones. Se comparó el SHA-256 de cada foto y del clip Live con una segunda lectura de la dirección del mismo índice en el documento de la nota. Las 38 comparaciones coincidieron.
- **2 ZIP.** El lector independiente `zipfile` comprobó la lista, el orden, el CRC y la igualdad de bytes con los archivos individuales. Coincidieron las 38 entradas. Una fecha de creación distinta cambia la huella del ZIP aunque sus archivos sean idénticos.
- **Repetición.** Coincidieron las huellas SHA-256 de los 50 medios individuales entre las dos pasadas completas. Los tamaños y huellas de la segunda figuran en [EVIDENCIA.json](EVIDENCIA.json). El registro público sustituye los identificadores de los nombres de archivo por números de caso. Se omiten las direcciones temporales, los datos de sesión y las respuestas brutas.

Después se extrajo el ZIP de instalación y se repitieron los enlaces 2 y 9. Las diez descargas terminaron y las ocho entradas del ZIP de la nota volvieron a coincidir con los archivos individuales. Esta prueba adicional mostró una [variación de resolución entre sesiones](INVESTIGACION.md) en seis fotos. No se sumó al registro de la pasada completa.

## Interfaz anterior y fallos controlados

Además de las descargas reales, se cargó la extensión en un entorno de navegador con páginas de prueba controladas y estructuras observadas de Douyin. Esto permitió repetir escenarios que el sitio no ofrece a voluntad.

- 35 comprobaciones de interfaz cubrieron posición, hover, retirada del botón, foco, Tab y Mayús+Tab, cierre por teclado, fondo y ×, fundidos, tema claro y oscuro, cordón, inversión del giro, persistencia, movimiento reducido, cambio de ruta sin recarga, recuperación de elementos retirados, rechazo de un ID distinto, reintento y apertura desde el popup. Se revisaron los anchos 360, 440, 768, 769, 930, 1043, 1044 y 1100 px, además del escritorio de 1340 px.
- 9 comprobaciones de recuperación cubrieron descargas simultáneas, doble clic, creación del documento auxiliar, HTML con HTTP 200, error 403 de un JPEG con alternativa WebP, lote incompleto, cierre y reapertura durante el ZIP, navegación, nombres repetidos y limpieza de registros. Una entrada fallida canceló el ZIP completo.
- Se probó el popup real con una publicación en Douyin y con las vistas controladas de video, nota, perfil, modal y sitio externo. Para reproducir una pestaña sin inyección inicial se excluyó la URL de prueba del registro automático en una copia temporal. El botón del popup inyectó la interfaz y apareció el icono de respaldo al fallar la miniatura.

La revisión de código detectó dos posibles carreras. El documento auxiliar podía aparecer antes de terminar de cargar sus módulos y el evento de descarga completa podía llegar durante una consulta de estado. Se corrigieron compartiendo la promesa de creación y procesando en orden las notificaciones de cada descarga. También se comprobó la recuperación del foco y del estado tras cerrar el panel.

## Revisión del panel oscuro

- En el navegador integrado se consultaron dos notas y dos videos. Se cotejaron las claves públicas de 37 fotos, un clip Live y dos videos con las filas del panel local. Para las notas se contrastaron tanto el HTML como los datos montados. Se probaron únicamente los identificadores y la presentación, sin repetir las transferencias reales.
- Al sustituir los ID visibles por números de fila, se repitieron las pruebas de la vista local con 11 estados en 22 tamaños de ventana. Los 242 casos pasaron con la numeración completa, el panel centrado y los controles dentro de sus límites. En una lista simulada de 200 fotos y 200 clips Live se comprobó que cada botón conservase su clave de descarga del 01 al 400. También se probaron siete estados del acordeón.
- Se verificaron el clic en la flecha, el doble clic, el ZIP, el cierre, los reintentos y la vuelta del foco. Se compararon los recorridos de la flecha y la bandeja, el acordeón y la apertura del panel con las referencias locales. La escala del panel se adapta al espacio disponible.
- El rediseño se probó en una vista local del navegador integrado. Las pruebas posteriores con descargas reales en Brave se describen en la sección sobre Download.

## Revisión anterior del botón sobre el corazón

En Chromium para Windows se probó el panel oscuro con la extensión cargada desde la carpeta actualizada. La posición se comprobó en el navegador midiendo los centros de los iconos y verificando qué elemento recibía el clic. No fue necesario dar «Me gusta».

- **Galerías y visor de perfil.** En la foto 16 de la nota 14, se midieron 74 px desde el centro de la flecha hasta el del corazón y otros 74 px desde el corazón hasta el icono de comentarios. La diferencia horizontal entre el botón y el corazón fue de 0,02 px. Al cerrar el visor de un perfil sin otra publicación abierta, el botón desapareció.
- **Videos con reacciones en una fila.** El botón quedó al inicio del título, encima del corazón. En las vistas medidas la separación vertical fue de 46 o 59 px según la altura del título.
- **Cambios de vista.** Se probó la apertura de comentarios, el cambio de tamaño, el modo ampliado y la carga tardía de los controles. El botón se redujo cuando la columna se acortó. En una ventana de 860 × 520 px se apartó 50 px a la izquierda para no cubrir las flechas. Con la respuesta de detalle retrasada intencionadamente, apareció un único botón en la esquina que luego se desplazó a su posición.
- **Descargas.** Se volvieron a visitar los 14 enlaces. En los perfiles 10 y 13 se abrió el visor por su dirección porque la cuadrícula no cargó. En el enlace 5, un aviso de inicio de sesión tapó la vista directa. Se abrió el mismo video en el visor público del autor y se verificó el ID antes de descargar. Las 52 descargas terminaron. Coincidieron las huellas SHA-256 de los 50 archivos individuales con la pasada anterior y se comprobaron el orden, el CRC y los bytes de las 38 entradas de los dos ZIP.
- **Pruebas controladas.** En el navegador se superaron 50 comprobaciones de posición y navegación, 23 de interfaz y 9 de recuperación. Incluyeron el teclado, el cambio de publicación, la sustitución de controles por la página, la salida de pantalla completa con el panel abierto y la recuperación del progreso de un ZIP al volver a abrirlo. Estos escenarios se ejecutaron con un arnés externo a la carpeta instalable y se cuentan aparte de las pruebas de Node.js.

## Posición actual bajo Seguir

Se probó el botón en Chromium para Windows con la extensión cargada desde la carpeta actualizada y perfiles de prueba sin iniciar sesión. Se usaron los enlaces 2 y 4 para videos directos, 9 y 14 para galerías y el visor del perfil 10. El enlace 2 redirigió al inicio en una sesión. En la repetición cargó la publicación correcta y se completaron las pruebas.

- **Barra lateral.** En 39 mediciones de dos rondas se comprobó la coincidencia horizontal con el centro de Seguir, el acceso por cinco puntos del botón y la ausencia de solapes con otros controles visibles. Los videos tenían dos listas de recomendaciones en el DOM. La primera estaba oculta en escritorio. En las notas se verificó también la apertura de los comentarios.
- **Pantalla completa.** En seis capturas del modo ampliado de Douyin y siete del modo nativo, el botón tenía tamaño cero y no se podía pulsar. Al salir se recuperó un único acceso. El visor normal del perfil conserva la flecha sobre el corazón.
- **Ventanas estrechas.** A 860 × 740 px el video mostró las recomendaciones debajo del contenido. La flecha pasó al inicio del título. En las notas el borde derecho de la barra quedó fuera de la ventana y la flecha volvió a la columna de reacciones. Al ensanchar la ventana se recuperó la posición bajo Seguir.
- **Descargas desde el lateral.** Se verificaron los videos 2 y 4, la primera foto de la galería 14 y el ZIP de la nota 9. Los dos MP4 y la foto coincidieron byte por byte con la referencia anterior. El ZIP pasó el control de CRC y coincidieron los nombres, el orden y el contenido de sus siete fotos y del clip Live. No quedaron transferencias pendientes.
- **Casos controlados.** Se ejecutaron 166 comprobaciones sobre estructuras locales y 23 del panel. Se incluyeron el intercambio entre las dos listas de recomendaciones, cambios de descripción, acumulación de vistas, foco, teclado, entrada en pantalla completa con el panel abierto y desaparición de los controles durante la reproducción. Las pruebas locales de Node.js se cuentan aparte.

Para repetir la comprobación visual, abre un video y una galería larga con una ventana ancha, pulsa la flecha y cierra el panel. Amplía el reproductor dentro de la pestaña y sal. Repite con pantalla completa nativa. Comprueba que no se vea ninguna flecha de la extensión mientras está ampliado y que vuelva una sola al salir. Estrecha y ensancha la ventana y repite la apertura del panel.

## Revisión anterior del menú Download y del indicador circular

Se usó Brave 1.101.68 para Windows, con un perfil temporal sin sesión personal. Se numeraron las páginas según la lista inicial. En los perfiles 10 y 13 se probó la página sin selección y después la publicación de referencia en el visor del perfil. Las transferencias de esta serie se iniciaron desde un módulo de prueba que usó la cola y el panel de la extensión. El sitio, los archivos, la creación de los ZIP y el guardado del navegador fueron reales. Las pruebas con clics en la ventana se contabilizaron por separado.

- **Distribución.** Se midieron los controles y las miniaturas de las publicaciones. Con un solo archivo se ofrece la flecha de la fila. En las notas 9 y 14 se añade **Download** con **ZIP** e **Individual**. Cada tarjeta conserva su número, formato y miniatura, con una etiqueta para video o Live.
- **Antes del cambio.** En 35 de 37 descargas de fotos, la barra nunca llegó a dibujarse en los cuadros registrados. En esa serie, salvo la primera foto de cada nota, las demás se pidieron después de haber solicitado el ZIP. Las repeticiones pueden reutilizar recursos. La velocidad de estas pruebas no representa la de todas las conexiones.
- **Después del cambio.** Se pidieron las fotos antes de las operaciones colectivas. El indicador de actividad y el texto aparecen al iniciar el trabajo. Al cambiar de lámina se cancela el temporizador del aviso anterior. El círculo usa el mismo ciclo de tres arcos y comienza con el arco central ya trazado.
- **Progreso.** Se cotejó cada porcentaje observado con la parte entera de la proporción entre bytes recibidos y tamaño total. Si falta algún tamaño, incluso de una fila pendiente, se oculta el porcentaje. En un ZIP se cuentan los bytes de los archivos originales, sin los encabezados del contenedor. Una operación rápida puede terminar sin mostrar un porcentaje intermedio.
- **Alcance.** Los tiempos se obtuvieron con `requestAnimationFrame` en una instancia de prueba sin ventana y con el documento visible para el motor del navegador. No miden el tiempo de respuesta del monitor físico. Una capa de inicio de sesión o verificación de Douyin puede interceptar la flecha aunque el reproductor haya recibido datos públicos. La prueba de transferencia y la prueba del clic son independientes.


### Resultados

- **14 enlaces.** Se completaron 70 operaciones que guardaron 110 archivos temporales, incluidas las repeticiones. Los 50 medios distintos coincidieron por SHA-256 con la referencia de este proyecto. Las 38 entradas de los dos ZIP coincidieron en orden, CRC y contenido con las descargas individuales.
- **Estado al pulsar.** En una prueba local, el aviso de reposo reaparecía durante 168 ms al pulsar otra flecha tras una descarga. Tras quitar la espera, el primer cuadro registrado 16 ms después del clic ya indicaba «Descargando 02». En los 5 796 cuadros de la serie automática con transferencias activas no reapareció el texto de reposo. Se observaron 2 677 cuadros con porcentaje y todos coincidieron con los bytes registrados. En 14 de las 37 fotos no se alcanzó a registrar un porcentaje del 1 al 99 %.
- **Clics con la ventana abierta.** En pruebas adicionales de Brave se guardaron y verificaron once archivos temporales entre los enlaces 4, 9, 10 y 14. En ambas galerías se pulsaron dos flechas seguidas y se observó «Descargando 2 archivos» seguido de «2 guardadas». Se comprobó el ZIP de la nota 14 y la selección de la foto 03 y el Live 08 de la nota 9. El círculo y el estado aparecieron entre 9 y 22 ms después de cada clic de descarga observado. Las confirmaciones duraron unos 3,1 s. La comprobación mediante clics no cubrió los 14 enlaces.
- **Fallos controlados.** Con datos de prueba en Brave y Chromium se cubrieron siete escenarios por navegador, incluidos tamaños desconocidos y un fallo HTTP 503 en la sexta lámina de diez. Tras el aviso «9 guardadas · Falló la 06», el reintento recuperó únicamente la sexta. También se verificaron la creación y el guardado del ZIP con trece entradas.

## Progreso por archivo y recuperación · 27 de diciembre de 2026

Se cargó la carpeta local en perfiles temporales de Chromium 156.0.8078.4 para Windows. Se completaron dos pasadas por los 14 enlaces usando los controles del panel. Cada conjunto de 50 medios y dos ZIP sumó 160 215 428 bytes, sin contar copias adicionales de las pruebas de interacción. Las publicaciones de Douyin y las pruebas con datos controlados se verificaron por separado.

### Publicaciones de Douyin

- **14 enlaces y 50 medios.** Se guardaron 12 videos, 37 fotos y un clip Live. Las huellas SHA-256 y las dimensiones coincidieron con [la referencia ya decodificada](EVIDENCIA.json). Los videos 03 y 04 conservaron respectivamente 2160 × 3840 y 3840 × 2160 a 60 fps. Al cerrar el panel en el 03 y reabrirlo, el indicador recuperó el avance de la misma transferencia.
- **Galerías 09 y 14.** Se guardaron los 8 y 30 archivos mediante **Individual** y se descargaron los dos ZIP. Se verificaron las 38 entradas por nombre, posición, CRC y contenido frente a los archivos sueltos. Al contrastar los dos ZIP de cada galería, las únicas diferencias entre pasadas fueron los campos de fecha y hora de creación de las cabeceras. En la 09 se probaron también las flechas de la foto 03 y del Live 08, juntas y por separado. El clip pertenece a la séptima foto y conserva el nombre `live_07.mp4`.
- **Perfiles 10 y 13.** En cada perfil se comprobó que el botón no apareciera antes de elegir una publicación. Después se abrieron los videos de referencia en el visor de ese perfil y se verificó el ID de cada descarga.
- **Incidencias del sitio.** En algunos intentos el 05 mostró una pantalla de acceso y los enlaces 06 a 08 redirigieron a recomendaciones. Esos intentos no se cuentan como descargas válidas. Se repitieron las visitas y se contrastó el ID con el de la publicación solicitada.

### Pruebas controladas

- **Tiempo real.** Se sirvió el MP4 del enlace 04 desde un servidor local de prueba en 51 fragmentos, separados cinco segundos. El módulo de transferencia completó la validación en 250,95 s y devolvió los 4 709 971 bytes originales. En otra prueba se detuvo la respuesta tras 16 000 bytes sin anunciar el tamaño. Pasados 30 s sin más datos, el módulo recuperó el mismo archivo desde la segunda dirección de la variante. Las pruebas automáticas también cubren el límite con reloj simulado y la validación sin temporizador de red.
- **Montaje tardío.** Se abrió el panel con las dos listas de reproducción vacías y se entregó el enlace 350 ms después. Se repitió el escenario con una variante MP4 ya anunciada, pero sin dirección. En ambos casos se activó la flecha sin reabrir el panel.
- **Interacción.** Se probaron **Todas** y **Cancelar** arriba y al final de una lista en cinco tamaños de ventana, con 20 clics correctos. Se verificaron **Ninguna**, el menú, el foco, **Esc**, la vista estrecha y el movimiento reducido. En una imagen de prueba, dos clics rápidos generaron una sola descarga. Tras el plazo de 1,4 s se pudo volver a guardar el mismo archivo.
- **Indicadores.** Se comprobaron 72 combinaciones de ancho y progreso en Chromium, de 320 a 1024 píxeles. El pie mostró 29 % para 29 de 100 MB, conservó los tamaños pequeños en B o KB y ocultó el porcentaje cuando el total era desconocido o incoherente. Durante la verificación ocultó los contadores de transferencia.
- **Recuperación.** Con las filas 02 y 04 seleccionadas, estas dos fueron las únicas marcadas como activas. Un error HTTP 503 en la 04 permitió guardar la 02 y reintentar solo la 04. El fallo de una entrada del ZIP no produjo un ZIP parcial. Al reintentar se guardaron las cuatro entradas y se vaciaron los registros de sesión. En pruebas automáticas se descartaron deliberadamente mensajes finales y acuses para verificar que se repita el aviso sin duplicar el guardado.

Los escenarios de carga tardía, doble clic, fallo parcial y recuperación del ZIP también pasaron en perfiles temporales de Brave (Chromium 159.0.8154.113) y Microsoft Edge 159.0.4402.78. En cada navegador se contrastaron los archivos guardados y el contenido del ZIP con las imágenes locales de prueba. En las visitas reales, Brave guardó el video 04 y Edge guardó los videos 03 y 04. Los tres MP4 coincidieron por SHA-256 con las referencias de 4K. En Edge se repitió la visita al 04 tras redirecciones a recomendaciones. La serie completa de 14 enlaces corresponde a Chromium 156.

## Interfaz en inglés y animaciones de descarga

Las descargas y mediciones de las secciones anteriores corresponden a revisiones previas. Se conservan los mensajes que aparecían entonces. Para revisar la interfaz en inglés se cargó la extensión en perfiles temporales de Chromium 156.0.8078.4 para Windows.

### Panel en Douyin

Se volvieron a visitar los 14 enlaces sin iniciar sesión. Se comprobaron los 14 paneles y sus 50 filas disponibles. En cada publicación se verificaron el identificador, la cantidad de archivos, las etiquetas en inglés, el aviso **Best available quality** y el cierre con **Esc**. Se repitieron algunas visitas después de que Douyin mostrara avisos de acceso o el tutorial del reproductor.

- Los videos 1 a 4, 6 a 8, 11 y 12 mostraron una fila por publicación en la vista directa.
- En el enlace 5, el aviso de inicio de sesión impidió pulsar el botón en la vista directa. Se abrió el mismo video en el visor público del autor. Se comprobó que el identificador de la fila coincidiera con el del enlace original.
- En los perfiles 10 y 13, la flecha permaneció oculta en la cuadrícula y apareció sobre el corazón al abrir el video en el visor. Cada video mostró una fila.
- La galería 9 mostró siete fotos y un clip Live. La 14 mostró treinta fotos. Ambas ofrecieron **Download → Individual** y **Download → ZIP**.

En esta ronda se comprobó la interfaz en las páginas reales. Para verificar las descargas y la recuperación tras un error se utilizaron archivos locales de referencia.

### Descargas y controles con datos locales

- **Panel y ventana emergente.** Se abrió una galería de dos fotos y una publicación de video. Se comprobaron el menú **Download**, la selección completa, la opción de cancelar, las teclas de dirección, **Esc** y la apertura y el cierre de la tarjeta **抖音セーバー**. La ventana reconoció la pestaña de video y mostró **Video detected**.
- **Descarga rápida.** Un doble clic produjo una solicitud y un solo archivo. Al finalizar, el pie mostró **Photo 01 saved · 720 × 715** y se actualizó la etiqueta accesible. La flecha terminó su animación antes de mostrar la marca de verificación. La fila volvió a habilitarse al concluir el bloqueo de 1,4 s.
- **Descarga lenta.** Se cerró y reabrió el panel mientras se esperaba la segunda imagen. La fila siguió activa y recuperó su color sin repetir la animación inicial. El mensaje final fue **Photo 02 saved · 736 × 736**.
- **Movimiento reducido y recuperación.** Con movimiento reducido, ambas flechas indicaron actividad sin animarse. Se simuló un error HTTP 503 en la segunda foto de una selección. La primera se guardó y **Retry** volvió a solicitar únicamente la segunda.
- **Integridad.** El ZIP mostró un solo indicador de progreso. Se comprobaron el orden y el CRC de sus dos entradas. Las fotos guardadas desde cada fila, los archivos de **Individual** y el contenido del ZIP coincidieron byte por byte con los originales. Al terminar no quedaron operaciones en el almacenamiento de sesión.

Las capturas de las guías muestran el panel de la extensión con las mismas dos ilustraciones de prueba. La vista de video usa la segunda como miniatura.

## Repetir las pruebas

La instalación normal no requiere herramientas de desarrollo. Para ejecutar las **113 pruebas locales**, desde esta carpeta de proyecto en una terminal con Node.js 24 se puede usar el siguiente comando.

```sh
node --test tests/*.test.mjs
```

Las pruebas locales usan datos sintéticos y se ejecutan sin conexión ni paquetes externos. Comprueban rutas, IDs largos, lectura de datos, selección de variantes, mensajes MV3, archivos incompletos, pistas, formatos, nombres, CRC, límites de ZIP, selección de láminas, progreso, animaciones, avisos, reintentos y los siete estados de la ventana emergente.

Para repetir la prueba en vivo, carga la carpeta en un perfil nuevo. Abre un video, una galería de fotos, otra con un clip Live y un video desde un perfil. Compara la selección con la pestaña Network de DevTools y descarga cada tarjeta. En cada nota pulsa dos flechas seguidas, comprueba el indicador, guarda dos láminas desde Individual y descarga también el ZIP. En los perfiles abre una publicación y verifica que el ID coincida con el modal. Repite la comprobación de dimensiones y audio con FFprobe y la de integridad con el gestor de ZIP. La guía de [pruebas de extensiones de Playwright](https://playwright.dev/docs/chrome-extensions) describe el entorno de navegador utilizado.

## Límites conocidos

- El sitio puede solicitar inicio de sesión o impedir el acceso a una publicación. Si el reproductor no carga o cambia su estructura React, el lector puede no encontrar los medios. La ruta de lectura del HTML se comprobó en las notas.
- Se eligió la mejor variante MP4 autónoma observada según el criterio documentado. No se combinan pistas DASH independientes, no se descifran recursos y no se recodifican archivos. Un video normal realmente mudo puede rechazarse por falta de pista de audio. Los clips Live sí admiten silencio.
- Las variantes HEVC o HDR pueden necesitar un reproductor compatible. Una sesión distinta puede recibir otros tipos de archivo, calidades o servidores. No se ha probado cada derivado de Chromium ni una sesión autenticada.
- La extensión admite hasta 200 posiciones de galería, seis operaciones concurrentes y tres transferencias por lote. Intenta hasta ocho direcciones por elemento y cancela cada intento tras 30 segundos seguidos sin datos. Mientras haya progreso no se aplica un plazo total de cuatro minutos. No sigue redirecciones a otros servidores. Los ZIP deben ocupar menos de 4 GiB, incluidas las cabeceras. La memoria y el espacio temporal disponibles también pueden limitar archivos grandes.
- Las pruebas se concentraron en los enlaces facilitados y en escenarios controlados. No se comprobó una descarga cercana al límite de 4 GiB ni la conservación de trabajos tras cerrar el navegador completo.
