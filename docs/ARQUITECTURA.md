# Arquitectura

La extensión usa Manifest V3 y JavaScript nativo, sin paquetes externos, servidor propio ni compilación. Conserva los iconos de la extensión y la paleta oscura de la v2. Los controladores, la selección de medios, la comunicación y las descargas se escribieron de nuevo.

## Una descarga de principio a fin

1. **Identificar.** `core/route.js` reconoce el origen de escritorio y conserva el ID como texto. Si existe un modal, este tiene prioridad. `ui/page.js` escucha los cambios de historial, incluida la navegación sin recarga. Un perfil sin selección carece de botón de descarga.
2. **Leer.** Al abrir el panel, `core/worker.js` ejecuta `readPost` de `core/read.js` en la página solicitante. La función lee el reproductor o la nota incluida en el HTML. Devuelve el ID, el título y los medios de la publicación solicitada. Para cada medio, toma como `mediaId` el último segmento de `images[].uri` o `video.uri` cuando está disponible. Las alternativas se detallan en [Identificadores del panel](INVESTIGACION.md#identificadores-del-panel). Si el reproductor aún no ofrece direcciones, se buscan otras fuentes del mismo ID. Mientras el panel siga abierto se repite la consulta de forma acotada cuando las listas están vacías o una variante MP4 propia todavía no tiene dirección.
3. **Ordenar.** `core/catalog.js` clasifica las variantes y mantiene el orden de Douyin. Cada foto Live va seguida de su video. El panel recibe el `mediaId`, la miniatura, el formato, la disponibilidad y las dimensiones conocidas. Las claves internas (`img_01`, `live_01`, `video_<ID>`) determinan los nombres de archivo.
4. **Validar la selección.** Al descargar o reintentar, el worker vuelve a leer los enlaces. Comprueba documento, origen, ID de publicación, cantidad de filas y, para cada medio elegido, clave e identidad. Si falta el `mediaId`, usa una huella SHA-256 de la primera URL disponible, incluso si la lista tiene una sola fila. Antes de calcularla, elimina `x-signature` y `x-expires` y ordena los demás parámetros. Rechaza duplicados, sustituciones y selecciones incompletas para ZIP.
5. **Transferir.** `download/offscreen.html` carga `offscreen.js` y mantiene los Blob fuera de la pestaña. Los mensajes llevan instrucciones, direcciones y estado, sin codificar los archivos en Base64. `download/prepare.js` prueba los servidores de una variante antes de pasar a la siguiente. Cada intento admite 30 segundos consecutivos sin datos desde la petición o desde el último fragmento con bytes. El reloj se detiene al completar el cuerpo de la respuesta. La validación y el ZIP quedan fuera de ese plazo.
6. **Comprobar.** `download/check.js` contrasta el tamaño anunciado con los bytes recibidos. Reconoce las imágenes por su contenido y las decodifica. En MP4 examina el contenedor, las descripciones de muestras, las pistas y las dimensiones. El audio es obligatorio en un video normal y opcional en un clip Live. Salta los bloques de contenido grandes. Este control de estructura es más ligero que la decodificación completa descrita en el [registro histórico](PRUEBAS.md).
7. **Agrupar.** Solo para **ZIP**, `download/zip.js` genera un ZIP32 en modo STORE, con nombres UTF-8 y CRC-32 por fragmentos. Las fotos y los videos ya vienen comprimidos. Evitar otra compresión ahorra CPU y deja los bytes intactos. Si falla un componente, se descarta el ZIP entero.
8. **Guardar.** El documento auxiliar crea una URL Blob local. El worker valida el nombre y la URL, llama a `chrome.downloads.download` con `uniquify` y vincula el ID de descarga con la operación en `storage.session`. Combina eventos con una consulta inmediata para cubrir archivos muy rápidos. Solo `complete` confirma el guardado. Al terminar o interrumpirse la descarga, el worker envía `release` antes de borrar el registro. La liberación es idempotente. Aunque el worker reenvíe el mensaje por falta de confirmación, el documento auxiliar revoca la URL Blob y libera el turno una sola vez.

## Modos y cola

| Acción | Solicitud | Destino relativo a Descargas |
| --- | --- | --- |
| Flecha de fila | Una por archivo. Se pueden añadir otras filas mientras haya descargas directas en curso. | `douyin/` |
| **Download** → **ZIP** | Un ZIP con todas las filas en orden. Requiere al menos dos y todas disponibles. | `douyin/douyin_note_<ID>.zip` |
| **Download** → **Individual** | Una selección en orden de publicación. Cada archivo se guarda por separado, incluso si solo se marca uno. | `douyin/<ID>/` |

`<ID>` identifica la publicación. Cada solicitud recibe un `token`. En **Individual**, el par `token` y `itemKey` identifica cada archivo aunque termine fuera de orden. El worker usa la subcarpeta del ID solo cuando recibe `itemKey`.

`download/offscreen.js` admite hasta seis solicitudes y ejecuta hasta seis tareas simultáneas en total. Una selección **Individual** ocupa una solicitud hasta que termina el último archivo. Procesa hasta tres a la vez y deja el resto en cola. Un ZIP ocupa una tarea y `prepare.js` obtiene hasta tres de sus componentes en paralelo. Si ya hay seis solicitudes, se rechaza la siguiente con un aviso.

Tras recargar la misma pestaña, `offscreen.js` rechaza la solicitud completa si incluye algún archivo que el documento anterior dejó en curso o en cola para la misma publicación. La comparación se hace por clave. En **Individual** se libera cada clave por separado y en **ZIP** se liberan todas a la vez.

## Progreso y reintentos

- `prepare.js` cuenta los bytes recibidos por fragmento. Usa el tamaño anunciado por la variante o un `Content-Length` válido sin `Content-Encoding`. Al cambiar de servidor o variante reinicia solo el contador de ese archivo. Los avisos de avance se agrupan aproximadamente cada 120 ms salvo los cambios de fase, de total o del primer fragmento.
- `ui/transfers.js` suma los bytes del lote e ignora mensajes atrasados por número de secuencia. Solo calcula el total si no hay fallos y se conoce el tamaño de cada archivo, incluidos los que siguen en cola.
- El pie conserva el círculo de actividad (02/06). El porcentaje se calcula con `Math.floor(recibidos * 100 / total)` cuando se conoce un total coherente y aún se transfieren datos. Si el primer fragmento es pequeño, la interfaz cambia la unidad del numerador para mostrar, por ejemplo, **16.0 KB of 4.7 MB**.
- **Downloading** o **Collecting** indican transferencia. En ZIP, el recuento corresponde a archivos validados. El 100 % mide los bytes recibidos. **Verifying**, **Creating ZIP** y **Saving** indican las fases restantes. El círculo y el estado aparecen en cuanto se pulsa el botón de descarga. Al recibir los primeros datos, el panel muestra de inmediato los bytes recibidos y, si se conoce el tamaño total, el porcentaje.
- En las descargas sueltas e **Individual**, cada flecha distingue espera, actividad, éxito y error. Solo las filas activas reciben `aria-busy="true"`. En **ZIP** hay un indicador común. La cabecera permanece por encima de la lista al desplazarla.
- El lote sigue activo hasta que todos los archivos tienen resultado. Si se guarda uno, el pie muestra el tipo, la posición cuando hay varias filas y las dimensiones medidas al validar el archivo. Si se usó otra variante, añade **alternate version**. En lotes y ZIP se indica la cantidad. El aviso de éxito dura 3,1 s.
- Las flechas recién guardadas bloquean el doble clic durante 1,4 s. El plazo se asocia a la publicación, la clave y la identidad del archivo, independientemente del aviso. Al reabrir se actualizan los números de fila y se descartan las marcas de los archivos sustituidos.
- En **Individual**, la cola continúa aunque falle un archivo. **Retry** repite solo las descargas directas o individuales fallidas en su destino original. En **ZIP** vuelve a preparar el archivo completo. **Done** descarta el aviso. Si falla la lectura inicial, **Retry** vuelve a consultar la publicación.
- El estado se conserva por publicación en la pestaña. Cerrar y reabrir el panel mantiene el progreso y los reintentos pendientes. Las tareas aceptadas continúan en el documento auxiliar aunque se cierre la pestaña.
- La pestaña confirma que recibió el resultado final aunque el panel se haya cerrado. Si se pierde un mensaje o su respuesta, se permiten hasta tres envíos del aviso. El identificador de operación y el estado terminal evitan aplicar dos veces un resultado. El guardado no se repite.

## Interfaz

Los controles, mensajes y etiquetas accesibles del panel y de la ventana emergente están en inglés. Se conserva el nombre **抖音セーバー** y se muestra el texto original de cada publicación.

| Archivo | Responsabilidad |
| --- | --- |
| `ui/page.js` | Botón azul, apertura del panel, navegación, reintentos y coordinación de las descargas con el worker. |
| `ui/anchor.js` | Coloca el botón en la columna del autor, lo adapta al espacio disponible y lo oculta en los modos de pantalla completa. |
| `ui/panel.js` | Panel centrado (68/05), lista (48/01), carga, errores, foco, teclado y fundidos al desplazarse. |
| `ui/toolbar.js` | Menú **Download** (48/02), selección, avisos y círculo de actividad (02/06). |
| `ui/transfers.js` | Operaciones por publicación, progreso agregado, resultados y reintentos. |
| `ui/gestures.js` | Casillas de selección y animación de los libros de **ZIP**. En el menú **Download**, las tres tarjetas azules de **Individual** intercambian posiciones en 2200 ms al pasar el cursor sobre la opción o enfocarla con el teclado. |
| `ui/motion.js` | Entrada y salida del botón azul. |
| `ui/icons.js`, `ui/skin.css`, `icons/` | Recursos visuales locales y estilos aislados mediante Shadow DOM. |
| `ui/popup.html`, `ui/popup.css`, `ui/popup.js` | Acordeón informativo (76/03) con el estado de la pestaña. Se pliega y despliega con un clic. |

La flecha se alinea bajo **Seguir** en la ficha visible `user-info` de la publicación. En los videos, Douyin puede montar dos listas `related-video` para distintos anchos. Se mide la que ocupa espacio a la derecha del reproductor y se usa la cabecera `cover-age-title-container` como referencia vertical. En las notas, la fila de recomendaciones y comentarios se desplaza según la altura de la descripción. El botón sigue esa fila y deja intactas las dimensiones de la página.

Cuando falta la columna lateral o se abre un visor de perfil, la flecha usa la columna de reacciones o la fila del título, según el diseño. Si no queda altura para las flechas de navegación, se aparta a la izquierda. Tras 2,2 segundos sin controles se ofrece un acceso provisional en la esquina. Los cambios de tamaño y los montajes tardíos recolocan el mismo botón. Los observadores se desconectan al cambiar de publicación.

En modo ampliado, Douyin marca la vista de detalle con `isCssFullScreen`. En pantalla completa nativa el navegador informa el cambio mediante `fullscreenchange`. En ambos casos se oculta la flecha, se cierra el panel si estaba abierto y se vuelve a evaluar la ubicación al salir. Las descargas que ya aceptó el servicio de fondo continúan.

El popup no inyecta código. Al instalar o recargar la extensión, hay que recargar las pestañas de Douyin abiertas para que se ejecuten los scripts declarados en `manifest.json`. El panel y el popup siempre usan el modo oscuro y no guardan preferencias de tema.

La cabecera muestra el título y el total. Cada fila muestra la miniatura y su número de orden con el formato debajo. La numeración empieza en 01 y es independiente de la clave de descarga. **Download** aparece con varias filas y al menos una disponible.

El círculo de actividad (02/06) aparece solo en el pie. Al empezar cada archivo, la flecha de la fila (segundo icono de 55/02) se anima una vez y permanece azul durante la transferencia. Cuando se confirma el guardado, el botón dibuja la misma marca de Comimi que las casillas de **Individual** y recupera la flecha al terminar el aviso de la fila. Cada marca utiliza una máscara SVG independiente.

Si el archivo se guarda antes de que acabe la animación de la flecha, solo se retrasa la marca. El aviso del pie y el estado accesible se actualizan en cuanto se confirma el guardado. Al reabrir el panel, las filas activas recuperan el color sin repetir la animación. Con movimiento reducido los iconos cambian sin animarse.

En **Individual**, cada fila disponible funciona como una casilla de selección. **Select all** y **Deselect all** alternan la selección completa. **Download** exige al menos una fila marcada. **Cancel** sale sin iniciar la descarga. Durante una descarga directa se bloquean solo las filas del lote. Con **ZIP** o **Individual** se bloquean todas las flechas.

Los controles se habilitan al hacerse visibles. Las teclas **↑** y **↓** recorren el menú. **Esc** cierra primero el menú o sale de la selección. El panel se cierra con el tirador, un clic fuera o **Esc**. Esta tecla funciona incluso durante la apertura. Al salir se restaura el foco. Con movimiento reducido, los controles aparecen directamente.

Los textos de Douyin se insertan como texto plano. Las plantillas HTML y los SVG son locales. La hoja de estilos es el único recurso de la extensión accesible desde el origen web autorizado.

## Permisos y datos

| Permiso | Uso |
| --- | --- |
| `scripting` y `https://www.douyin.com/*` | Ejecutar `readPost` en la página de Douyin y reconocer la URL de la pestaña activa en ese origen. |
| `https://*.douyinpic.com/*` | Descargar las fotos ofrecidas por la página. |
| `https://*.zjcdn.com/*` y `https://*.douyinvod.com/*` | Descargar recursos de video. |
| `downloads` | Crear las descargas locales y detectar su finalización o interrupción. |
| `offscreen` | Alojar los Blob, validar las imágenes y crear el ZIP sin abrir otra ventana. |
| `storage` | Mantener en `storage.session` la asociación temporal entre cada descarga y su operación. |

Se eliminó el acceso global a sitios. Las solicitudes de archivos usan HTTPS, omiten credenciales y rechazan redirecciones. La extensión no solicita acceso a cookies, historial o depuración, no cambia las solicitudes de Douyin ni envía los datos a servicios de análisis. El navegador mantiene su propio historial de descargas.

## Mantenimiento

Si Douyin cambia de estructura, compara el ID de la URL con el detalle y el reproductor. Actualiza primero el adaptador de lectura. Si aparece un proveedor de medios nuevo, verifica el origen real antes de revisar tanto `host_permissions` como la validación de `mediaURL`. Conserva la verificación del tipo y del contenido.

Las referencias de implementación de Chromium son [scripting](https://developer.chrome.com/docs/extensions/reference/api/scripting), [offscreen](https://developer.chrome.com/docs/extensions/reference/api/offscreen), [downloads](https://developer.chrome.com/docs/extensions/reference/api/downloads) y [ciclo de vida del worker](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle).
