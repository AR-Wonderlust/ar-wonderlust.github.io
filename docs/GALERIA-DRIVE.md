# Fotos y videos desde Drive

Carpeta seleccionada: https://drive.google.com/drive/folders/1apG5IsXUjhmB4Tabh126bA5qKlpitRu6

Compartir esta carpeta como Lector con `roma-asistente-drive@gen-lang-client-0905621291.iam.gserviceaccount.com` (si ya hereda ese acceso de la carpeta principal no hace falta repetirlo). No se necesita hacer pública la carpeta en Drive. Los archivos admitidos de esta carpeta se publican a través del servidor ROMA: subir solo material destinado a la web.

Se leen archivos directamente en Fotos web (categoría general) y en las subcarpetas Quebrada, Puna, Yungas, Valles. No se siguen accesos directos ni carpetas adicionales o anidadas. Los nombres de región no distinguen mayúsculas. Hasta 200 fotos/videos admitidos. La lista se actualiza al siguiente acceso una vez vencidos 5 minutos de caché; recargar la web para obtener la nueva selección. Tras borrar archivos puede haber hasta 5 minutos adicionales de caché del navegador.

Admitidos: MP4 H.264 (recomendado, 1080x1920 vertical, 8–15 segundos), JPG, PNG y WebP. No hay conversión automática de formatos. Límite de videos 25 MiB y fotos 5 MiB; conviene comprimir a 5–10 MB y menos de 1 MB respectivamente. Los archivos que exceden el límite no se publican.

## Aplicar en Ubuntu

```bash
cd ~/roma-asistente-web
git pull --ff-only
cd server
nano .env
```

Agregar una única línea (o actualizarla si ya existe):

```dotenv
DRIVE_MEDIA_FOLDER_ID=1apG5IsXUjhmB4Tabh126bA5qKlpitRu6
```

Conservar DRIVE_FOLDER_ID: sigue siendo la carpeta de documentos del chatbot. No cambiar las claves ni el modelo.

```bash
sudo docker compose config --quiet && sudo docker compose up -d --build assistant
curl --fail-with-body --max-time 120 http://127.0.0.1:8010/gallery -H 'Origin: https://ar-wonderlust.github.io'
```

La respuesta debe tener `items` con los archivos publicados. Si la lista está vacía, revisar formatos, tamaños y ubicación. Si devuelve 503, revisar acceso de la cuenta de servicio a la carpeta. No compartir .env ni credenciales en capturas.

## Presentación

La portada muestra **solo videos por defecto**: hasta tres distintos simultáneos en escritorio y uno en pantallas de hasta 700 px. El marco se adapta a la proporción original de cada archivo, conservando completos los textos, logos y paisajes. Si hay uno o dos videos, se muestran solo esos. Los filtros eligen región; archivos de la raíz aparecen en Todos.

En escritorio, las tarjetas comparten una altura y reciben un ancho proporcional a su formato. La altura máxima es de 720 píxeles CSS; cuando hay pocos archivos verticales, la fila se centra con su ancho real. En móvil se adapta el alto al archivo y los filtros y controles quedan fuera de la imagen: un cuadrado se ve completo y un vertical ocupa un marco vertical. El tamaño se recalcula al cargar las dimensiones y al cambiar el ancho de la pantalla. Las bandas que estén grabadas dentro del propio archivo no se pueden quitar con este ajuste.

Para preparar nuevos materiales, se recomienda **1080 × 1920 px (9:16)** en vertical, **1080 × 1080 px (1:1)** para flyers cuadrados o **1920 × 1080 px (16:9)** en horizontal. Rediseñar el contenido dentro del lienzo elegido, sin estirarlo. El tamaño de exportación no es el tamaño fijo del bloque: la web se adapta a cada pantalla. Ampliar un archivo pequeño no recupera detalle que no tenga el original.

Los videos se reproducen sin sonido, en bucle y en línea. Se pausan fuera de pantalla, al ocultar la pestaña o mediante el botón Pausar. Con preferencia de movimiento reducido o ahorro de datos, se inicia pausado: estas preferencias no se interpretan como mala conexión ni activan fotos. Si el navegador bloquea la reproducción automática, se ofrece Reproducir.

La selección cambia cada 18 segundos si hay más archivos disponibles, los videos ya reprodujeron y no están esperando datos. Ver otros paisajes permite adelantar el cambio. Puede repetirse un archivo entre selecciones. Una foto de fondo no se descarga ni se muestra durante el modo video.

### Fotos únicamente para una conexión muy lenta

Cuando el navegador expone `NetworkInformation`, se activa el modo fotos si informa `slow-2g`, `2g` o un `downlink` finito, positivo y de hasta **0,35 Mbps**. `3g`, un RTT alto aislado, un celular o la ausencia de esta API no activan fotos por sí solos. Sin información de conexión, se empieza con videos.

Como comprobación adicional, dos videos distintos deben acumular cada uno **12 segundos continuos sin poder reproducir por falta de datos**, dentro de una ventana de 60 segundos, para pasar a fotos. Se cuenta únicamente con datos válidos ya recibidos, reproducción solicitada, galería visible y pestaña activa. No se cuentan pausas, búsqueda de posición, bloqueo de autoplay ni errores del archivo. Si un único video se detiene, primero se prueba otro. Cuando solo queda un video utilizable en la región, se exige una espera continua más larga de **24 segundos**, también después de recibir datos válidos, antes de activar fotos. Estos umbrales son heurísticas conservadoras de la capacidad de reproducción, no una medición exacta ni una prueba de que el problema esté en la conexión del visitante.

En modo fotos se liberan las fuentes de todos los videos mediante pausa, retirada de `src` y `load()`, para detener las descargas. **Probar videos** permite reintentarlo en cualquier momento. Si el navegador informa un cambio hacia una conexión favorable durante 15 segundos, se vuelve automáticamente a videos. Sin esa información, el reintento es manual. No se guarda esta decisión de forma permanente.

Un archivo ausente, un codec incompatible, un error HTTP o un bloqueo de reproducción automática **no activan fotos**. Los archivos que fallan se omiten durante esa visita y se prueba otro del mismo tipo y región. Si una fuente no entrega datos válidos en 25 segundos se salta sin diagnosticar conexión lenta. Si se agotan los archivos o falla el catálogo, se muestra un estado de indisponibilidad con Reintentar. El chat continúa disponible; el fallo de la galería no activa automáticamente fotografías.

## Funcionamiento y límites

Las credenciales quedan en el servidor. /media solo entrega IDs presentes en la lista permitida y formatos admitidos; no acepta URLs externas ni IDs arbitrarios de documentos. Se soportan solicitudes Range para MP4 mediante Drive API. Hay un máximo de seis transferencias simultáneas por proceso; el tráfico pasa por la VM y Cloudflare Tunnel, por lo que consume su conexión. Esta versión no copia todo Drive ni mantiene videos completos en RAM. Para tráfico alto convendrá almacenamiento/CDN de medios. La cuenta conserva su permiso de solo lectura.

Referencia de descarga parcial: https://developers.google.com/workspace/drive/api/guides/manage-downloads
