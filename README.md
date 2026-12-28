# Mapa Zebes

Visor táctil para los mapas grandes de Super Metroid de [snesmaps.com](https://www.snesmaps.com/maps/SuperMetroid/SuperMetroidMapSelect.html), pensado para el teléfono.

El mapa completo mide 16.896 × 14.336 píxeles: abierto como imagen ocupa cerca de 970 MB de memoria. La app lo lee fila por fila, lo corta en mosaicos de 512 px a varios niveles de zoom y los guarda en el teléfono. Después solo carga lo que está en pantalla.

## Uso

1. Descarga el PNG desde snesmaps.com (mantén presionado el enlace y elige «Descargar enlace»).
2. Ábrelo en la app con «Elegir el PNG».
3. Opcional: agrega la app a la pantalla de inicio. Funciona sin conexión.

Gestos: arrastrar, pellizcar, doble toque para acercar, doble toque y deslizar para zoom con un dedo, mantener presionado para poner una marca.

Necesita Chrome reciente o iOS 16.4 o posterior.

## Desarrollo

Sin dependencias ni compilación. Debe servirse por HTTP:

    python -m http.server 8765

`test/make-png.mjs` genera imágenes de prueba, por ejemplo `node test/make-png.mjs test/big.png 16896 14336`.

Este repositorio no incluye mapas ni gráficos del juego. Proyecto de fan sin relación con Nintendo ni con snesmaps.com.
