# Mapa Zebes

Visor táctil para los mapas grandes de Super Metroid de [snesmaps.com](https://www.snesmaps.com/maps/SuperMetroid/SuperMetroidMapSelect.html), pensado para el teléfono.

El mapa completo mide 16.896 × 14.336 píxeles: abierto como imagen ocupa cerca de 970 MB de memoria. La app lo lee fila por fila, lo corta en mosaicos de 512 px a varios niveles de zoom y los guarda en el teléfono. Después solo carga lo que está en pantalla.

## Uso

Abre con un mapa propio, dibujado desde los datos de salas y puertas (`schema.js`). No hay que descargar nada.

Para ver los gráficos del juego, en «Mapas»:

1. Descarga el PNG desde snesmaps.com (mantén presionado el enlace y elige «Descargar enlace»).
2. Ábrelo en la app con «Elegir el PNG».
3. Opcional: agrega la app a la pantalla de inicio. Funciona sin conexión.

Gestos: arrastrar, pellizcar, doble toque para acercar, doble toque y deslizar para zoom con un dedo, mantener presionado para poner una marca.

Necesita Chrome reciente o iOS 16.4 o posterior.

## Buscar objetos

En el mapa completo, «Buscar» lista los 100 objetos del juego. Al elegir uno, la app va al punto exacto, dibuja una ruta por puertas desde «Estoy aquí» (o desde la nave) y explica los pasos. La ruta no sabe qué mejoras tienes.

## Desarrollo

Sin dependencias ni compilación. Debe servirse por HTTP:

    python -m http.server 8765

`test/make-png.mjs` genera imágenes de prueba, por ejemplo `node test/make-png.mjs test/big.png 16896 14336`.

`data.js` se genera con `tools/build-data.py`.

## Créditos

- Posiciones de objetos y puertas: [sm_disassembly](https://github.com/InsaneFirebat/sm_disassembly), basado en los registros de P.JBoy (0BSD).
- Nombres y forma de las salas: [sm-json-data](https://github.com/vg-json-data/sm-json-data), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Convertidos a coordenadas del mapa.
- Mapas: [snesmaps.com](https://www.snesmaps.com/).

Este repositorio no incluye mapas ni gráficos del juego. Proyecto de fan sin relación con Nintendo ni con snesmaps.com.
