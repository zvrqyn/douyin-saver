<h1 align="center"><img src="docs/assets/download.gif" alt="" width="42" height="42" align="absmiddle"> Douyin Saver</h1>

<p align="center"><strong>Español</strong> &nbsp;·&nbsp; <a href="README.en.md">English</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a></p>

Guarda videos, fotos y Live Photos de Douyin en **Chrome, Brave o Edge**. Elige archivos sueltos o toda la galería en ZIP, sin recodificar.

<p align="center"><strong><a href="https://github.com/zvrqyn/douyin-saver/releases/download/v3.0.0/DOUYIN_SAVER_v3.zip">Descargar ZIP · v3.0.0</a></strong> &nbsp;·&nbsp; <a href="https://github.com/zvrqyn/douyin-saver/releases/tag/v3.0.0">Notas de la versión</a> &nbsp;·&nbsp; <a href="docs/assets/video.webp">Ver el panel de video</a></p>

<p align="center"><img src="docs/assets/panel.webp" width="650" alt="Panel de galería con dos ilustraciones en blanco y negro y un botón de descarga"></p>

El panel de descarga y la ventana emergente de la barra de herramientas están en inglés. Los textos de las publicaciones se muestran sin cambios.

> **¿Qué calidad se guarda?** Douyin Saver compara las versiones disponibles en tu sesión para elegir la de mayor calidad (**Best available quality**). En dos pruebas, [Douyin ofrecía 1080p por defecto](docs/INVESTIGACION.md#videos) y la extensión [guardó ambos videos en **4K a 60 fps**](docs/PRUEBAS.md#resultado-de-las-pruebas-reales).

## Instalación

Necesitas Chromium 116 o posterior. Puedes instalar la extensión sin Node.js ni pasos de compilación.

1. Descarga el ZIP y extráelo en una carpeta que vayas a conservar.
2. Abre `chrome://extensions`, `brave://extensions` o `edge://extensions` y activa **Modo de desarrollador**.
3. Pulsa **Cargar descomprimida** o **Cargar extensión sin empaquetar**. Elige la carpeta que contiene **`manifest.json`**.
4. Recarga las pestañas de [Douyin](https://www.douyin.com/) que ya tenías abiertas. La extensión aparece como **抖音セーバー**.

Si ya usas esa carpeta, pulsa **Recargar** en la tarjeta de la extensión y actualiza las pestañas de Douyin. Mantén activa una sola copia.

## Tu primera descarga

Abre una publicación y pulsa la **flecha azul**. En un video, búscala debajo de **关注** (Seguir), a la derecha de **推荐视频** (Videos recomendados). En una galería está bajo la descripción, junto a las pestañas de recomendaciones y comentarios.

Cada fila muestra el número y el formato del archivo. En una Live Photo, la foto y el clip ocupan filas consecutivas. Puedes guardar cada uno por separado.

Con un solo archivo, usa la flecha de su fila. Si hay varias filas y al menos una está disponible, pulsa **Download** para abrir el menú. Las rutas parten de la carpeta de descargas del navegador.

| Acción | Qué se guarda | Destino |
| --- | --- | --- |
| Flecha sobre la bandeja | El archivo de esa fila. | `douyin/` |
| **Download** → **ZIP** | Toda la publicación en orden. Si falta algún archivo, **ZIP** queda desactivado. | `douyin/douyin_note_<ID>.zip` |
| **Download** → **Individual** | Marca una o más filas y vuelve a pulsar **Download**. Cada archivo se guarda por separado. | `douyin/<ID>/` |

`<ID>` es el identificador de la publicación. **Individual** usa esa subcarpeta incluso si eliges un solo archivo. Chrome añade un sufijo si el nombre ya existe.

En **Individual**, pulsa una fila para marcarla o desmarcarla. **Select all** marca todas las filas disponibles y cambia a **Deselect all** para desmarcarlas. El pie muestra el total elegido y habilita **Download** al marcar la primera fila. Pulsa **Cancel** para salir sin descargar.

Para evitar duplicados, la flecha de cada fila se bloquea durante **1,4 s** tras guardar el archivo. Puedes seguir usando las otras flechas disponibles.

## Progreso y reintentos

- **Individual** procesa hasta tres archivos a la vez. La flecha se anima al iniciar la descarga, permanece azul mientras se transfiere el archivo y se convierte en una marca de verificación al guardarlo. Pasa el puntero sobre ella para consultar el estado de la fila. En **ZIP** hay un único indicador para todo el paquete.
- El pie muestra el progreso general, los datos recibidos y el porcentaje si se conoce el tamaño total. Al llegar al 100 %, la extensión aún puede estar verificando los archivos, creando el ZIP o guardando la descarga.
- Al guardar un solo archivo, el aviso indica si es una imagen, un video o un clip Live. Incluye el número de fila si hay varias y la resolución si se pudo verificar en el archivo. Para grupos y ZIP muestra el total de archivos guardados.
- Si falla un archivo en **Individual**, los demás continúan. Pulsa **Retry** para volver a descargar solo los archivos fallidos o reconstruir el ZIP completo. Pulsa **Done** para cerrar el aviso.

Cierra el panel con el tirador superior, un clic fuera o **Esc**. Si estás en el menú o seleccionando archivos, **Esc** sale primero de esa vista. Cambiar de publicación también cierra el panel.

## Preguntas frecuentes

<details>
<summary>¿Dónde está la flecha si no veo la barra lateral?</summary>

Si estás en un perfil, abre una publicación. Sin barra lateral, busca la flecha sobre el corazón o al inicio del título. Mientras se cargan los controles puede aparecer abajo a la derecha. En modo ampliado y en pantalla completa se oculta y el panel se cierra. Sal de ese modo para recuperarla. Si Douyin ofrece atajos, **Y** alterna el modo ampliado y **H** la pantalla completa.

El icono de la barra del navegador muestra el estado de la pestaña. Pulsa el título de la tarjeta para ver los detalles.

</details>

<details>
<summary>¿Dónde veo el progreso si cierro el panel? ¿Hay un límite de tiempo?</summary>

La descarga continúa en segundo plano. Reabre el panel en la misma publicación, sin recargar la página, para ver el progreso. El gestor del navegador muestra el archivo en la fase final de guardado.

Si pasan 30 segundos seguidos sin recibir datos, la extensión interrumpe ese intento y prueba otra dirección si está disponible. Una descarga que sigue recibiendo datos puede durar más de cuatro minutos.

</details>

<details>
<summary>¿Qué hago si aparece un error o el video no se reproduce?</summary>

Espera a que cargue la publicación, completa las verificaciones de Douyin y pulsa **Retry**. Pasa el puntero sobre el aviso para ver el motivo. Si cambió la lista, vuelve a abrir el panel. Si caducó el enlace, recarga la página.

Algunos MP4 en 4K requieren un reproductor compatible con HEVC y, en ciertos casos, HDR. El aviso indica si se usó una versión alternativa. Se omiten las versiones identificadas con marca de agua. Los textos y logotipos integrados en la imagen se conservan.

</details>

<details>
<summary>¿Qué datos utiliza la extensión?</summary>

Lee la publicación abierta y descarga los archivos desde los servidores de Douyin. El navegador prepara el ZIP en tu equipo. La extensión no solicita acceso a tus cookies ni a tu historial. [Consulta los permisos](docs/ARQUITECTURA.md#permisos-y-datos).

</details>

## Estructura del proyecto

```text
DOUYIN_SAVER_v3/
├── manifest.json   Configuración y permisos
├── core/           Lectura de publicaciones y elección de calidad
├── ui/             Botón, panel y ventana emergente
├── download/       Transferencia, validación y creación del ZIP
├── icons/          Iconos del navegador
├── tests/          Pruebas locales
└── docs/           Arquitectura, investigación y resultados
```

Para cambiar la posición del botón, empieza por [`ui/anchor.js`](ui/anchor.js). Para revisar cómo se elige la calidad, consulta [`core/catalog.js`](core/catalog.js).

Con Node.js 24 puedes ejecutar las pruebas desde la raíz del proyecto, sin instalar paquetes.

```sh
node --test tests/*.test.mjs
```

[Arquitectura](docs/ARQUITECTURA.md) · [Criterio de calidad](docs/INVESTIGACION.md#criterio-de-calidad) · [Pruebas y límites](docs/PRUEBAS.md) · [Archivos verificados](docs/EVIDENCIA.json)

## Licencia

[Licencia MIT](LICENSE) · © 2026 zvrqyn · [Avisos de terceros](docs/LICENCIAS.md)
