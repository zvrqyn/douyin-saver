# Qué entrega Douyin

## Método

El 26 de diciembre de 2026 se visitaron por separado 14 enlaces de prueba en el navegador integrado y en un perfil temporal de Chromium. Se inspeccionaron el HTML de navegación, el DOM, los eventos de Network, las respuestas JSON y las solicitudes de medios. Se cotejaron el ID de la URL, el objeto montado y los archivos guardados al pulsar los botones de la extensión. Las pruebas se hicieron sin iniciar sesión.

Los resultados describen lo que sirvió la web de escritorio durante la prueba. Douyin puede cambiar las rutas, el formato de los datos, la lista de variantes o las condiciones de acceso. Las direcciones de medios son temporales y no se distribuyen.

## Hallazgos por tipo

### Videos

Los diez enlaces directos de video dieron respuestas XHR de `/aweme/v1/web/aweme/detail/`. La publicación de interés se identifica con `aweme_detail.aweme_id`. Hubo casos con varias respuestas para el mismo ID. Variaban las direcciones de reproducción y seguían coincidiendo las huellas de los archivos. Otras solicitudes, como las de recomendaciones, contienen publicaciones ajenas.

El reproductor ya tiene una representación de la publicación. En los casos observados, un elemento con `data-e2e="video-detail"` permitía encontrar `awemeInfo` en las propiedades de un componente React ascendente. Sus datos conservaban el ID y las alternativas de reproducción. Se eligió leer esa estructura al abrir el panel y al descargar. Así se evitan peticiones de detalle adicionales, interceptores permanentes y dependencias de parámetros internos de la API.

| Respuesta de red | Representación del reproductor | Uso |
| --- | --- | --- |
| `aweme_id` | `awemeId` | Identidad exacta como cadena |
| `video.bit_rate[]` | `video.bitRateList[]` | Comparar variantes de reproducción |
| `play_addr.url_list[]` | `playAddr[].src` | Alternativas de servidor del mismo archivo |
| `play_addr.width`, `height`, `data_size` | `width`, `height`, `dataSize` | Resolución y bytes previstos |
| `FPS`, `bit_rate`, `format` | `fps`, `bitRate`, `format` | Frecuencia, tasa y contenedor |
| `play_addr.file_hash` | Se contrasta externamente en las pruebas | Identidad del MP4 recibido |

La fuente activa del elemento HTML de video a veces era una dirección `blob:` y en varias sesiones se estaba viendo una resolución menor a la disponible. En los enlaces 3 y 4, la dirección principal anunciaba 1080p y la lista de calidades contenía 4K a 60 fps. En el enlace 12 una versión de 720p ocupaba más espacio que la de 1080p.

### Notas y Live Photos

Ambas notas llegaron con datos incluidos en el documento. En los bloques `self.__pace_f.push(...)` se identificaron filas JSON cuyo cuarto elemento contenía `aweme.detail`. El lector comprueba el ID y analiza únicamente datos con `JSON.parse`. Una vez montada la galería, el elemento activo también expone la publicación mediante `item` o `awemeInfo`.

En la nota 9 se observaron siete entradas de `images`. La séptima incluía un objeto de video de 960 × 720 con sus propias variantes. De ahí salen siete imágenes y un clip. Las treinta entradas de la nota 14 eran imágenes fijas. En estas notas la pista de nivel superior correspondía al acompañamiento del pase y se excluyó del inventario.

### Identificadores del panel

En las 37 fotos de las dos notas, el último tramo de `images[].uri` coincidió con la clave de la ruta de imagen antes de `~tplv-`. Cuando falta la URI, se reconoce ese patrón en la dirección de la miniatura validada. En el clip Live y los dos videos revisados, el valor de `video.uri` coincidió con las variantes del reproductor. Si falta, solo se acepta una clave común entre las variantes que la declaran.

El catálogo conserva el identificador como texto con las mayúsculas y los ceros originales. El panel muestra el número de fila (01, 02, 03…). La posición en la galería sigue determinando las claves internas de fotos y clips.

### Formatos de imagen

El campo `urlList` ofrecía JPEG y WebP con la indicación `q75`. Las direcciones de `downloadUrlList` contenían una plantilla de marca de agua. Se conserva la URL de visualización que suministra el sitio. A igualdad del nivel indicado se prefiere JPEG por compatibilidad y por continuidad con la v2. El parámetro de calidad, por sí solo, no demuestra superioridad perceptual entre dos códecs distintos.

La séptima foto del enlace 9 declaraba 1744 × 1308, mientras que el JPEG y el WebP medidos tenían 2880 × 2160. El validador decodifica las imágenes y obtiene sus dimensiones reales. No redimensiona ni convierte.

En una prueba adicional con la extensión extraída del ZIP, la misma nota llegó con otra plantilla, `tplv-dy-aweme-images-v2`. Las seis primeras fotos conservaron su identificador pero pasaron de 2880 a 1920 píxeles de lado largo. Se midieron ambas alternativas de cada foto, JPEG y WebP, y coincidieron en dimensiones. La séptima mantuvo 2880 × 2160. En otra visita se volvió a observar la oferta de 2880 píxeles. La extensión respeta la oferta de la sesión activa y no modifica parámetros de las URL para solicitar tamaños que no se ofrecieron.

### Perfiles y navegación

Los enlaces 10 y 13 abren perfiles. `showSubTab=video` selecciona una sección. Al pulsar una tarjeta se observó `modal_id` con el ID del post. El ID anterior puede permanecer un momento en el reproductor al cambiar de obra. Además, el pie de la página incluye enlaces a publicaciones de otros autores.

Por eso el botón solo aparece con una selección identificable. Un ID de modal tiene prioridad y se exige que coincida con el del objeto consultado. Si Douyin cambia el ID en mitad de la lectura, se descarta esa vista. La extensión reconoce también `aweme_id`, probado en navegación controlada. Los ID se mantienen como texto para evitar el redondeo de enteros de 19 dígitos.

## Criterio de calidad

1. Considerar las alternativas reproducibles con identidad coherente y direcciones HTTPS de los servidores admitidos. Excluir las marcadas en el reproductor como reservadas, las que requieren clave y las direcciones reconocibles de marca de agua.
2. Elegir archivos MP4 autónomos. En los casos 1, 5, 7 y 12 se vieron pistas DASH sin sonido incorporado junto a MP4 con audio. El formato global de la publicación resultó insuficiente para distinguirlas.
3. Ordenar por superficie en píxeles, fps, tasa de bits y, como último desempate, tamaño. Para cada variante se prueban antes sus servidores alternativos. Si se usa otra variante, el panel lo señala.
4. Verificar el contenedor o decodificar la imagen antes de guardarla. El ZIP mantiene los bytes recibidos.

**Caso HDR del enlace 3.** La respuesta XHR y el reproductor usaban nombres diferentes para la misma codificación. El primer verificador descartaba la variante por el prefijo de uno de esos nombres y esperaba el archivo SDR de 20 195 933 bytes. Se cotejaron `video_extra.file_id` y `fileId`, URI, resolución, fps, tasa y tamaño con la oferta del reproductor sin clave. El MP4 entregado tenía 20 498 072 bytes y su MD5 coincidió con `file_hash`. FFprobe identificó HEVC de 10 bits, HLG, BT.2020, 2160 × 3840 a 60 fps y AAC. La prueba se repitió con ese criterio de identidad.

Estos resultados acreditan la selección de las variantes observadas en la web. No acreditan que el sitio ofrezca el archivo de cámara ni que una grabación carezca de marcas incorporadas por su autor.
