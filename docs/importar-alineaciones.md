# Piloto de importación de alineaciones

El piloto parte de `origin/develop` en `54e626d4c23df5f77d0ae9b24a057e768bce33a0`.

1. En el detalle del partido, abre **Editar información**, registra el **ID oficial de Liga MX** y guarda. El valor es el `idPartido` del informe arbitral.
2. En **Alineaciones**, abre **Importar alineaciones** y sigue el enlace al informe oficial. Guarda la página como HTML desde el navegador y selecciona el archivo en el diálogo.
3. Revisa las listas de local y visitante. El piloto vincula automáticamente coincidencias únicas de equipo, dorsal y nombre. Para resolver un conflicto, selecciona explícitamente un jugador de ese equipo. Usa **Dar de alta** si el jugador aún no está registrado.
4. Pulsa **Guardar Alineaciones** para publicar ambos equipos, o **Cancelar importación** para descartar el borrador. Si guardaste un alta, el jugador queda registrado en el plantel.

El archivo se lee en memoria en el navegador. El borrador exige 11 titulares por lado y una lista de suplentes para cada equipo. El alta desde el borrador envía solo el plantel al guardado administrativo. El guardado explícito utiliza el control de revisiones existente. Si llegan nuevas alineaciones publicadas durante la revisión, el piloto pide volver a importar.

## Fuente oficial

El 4 de diciembre de 2026 se compararon ambas rutas de Monterrey–Guadalajara. La ruta corta mostró el partido y cuatro listas vacías. La ruta completa devolvió 11 titulares y 10 suplentes por equipo. Los registros aparecen en `#titulares_infa` y `#suplentes_infa`, con el nombre en `h3.nombre` y el dorsal en `strong.numero`. [Ruta corta](https://ligamx.net/cancha/informeArbitral/159740) · [Ruta completa](https://ligamx.net/cancha/informeArbitral/159740/eyJpZENsdWJsb2NhbCI6IjE0IiwiaWRDbHVidmlzaXRhIjoiNyJ9)

El enlace se construye con `idPartido` y los IDs de local y visitante como cadenas en JSON codificado en Base64. Los IDs se tomaron de los enlaces a fichas de club del directorio de Liga MX. El modelo de HRLV ya tenía nombres de equipo, así que el piloto usa un mapeo explícito de los 18 clubes actuales. Un equipo que no esté en el mapeo desactiva la importación. [Directorio de Liga MX](https://ligamx.net/)

La apertura del informe es manual. Liga MX restringe el rastreo automatizado en su política publicada. El piloto queda limitado al formato HTML observado y habrá que revisar los selectores si el sitio cambia. La disponibilidad antes del inicio no se midió con esta consulta de un partido concluido. [Política de rastreo](https://ligamx.net/robots.txt)

## Verificación

- Se comprobó el detalle en Chromium con cuentas simuladas con y sin permiso administrativo, un partido sin ID, un ID inválido, un informe de otro partido, un club incorrecto y una lista incompleta.
- Se comprobó con datos sintéticos la revisión de las cuatro listas, la cancelación sin escrituras, un conflicto de dorsal y nombre, una coincidencia ambigua, el alta de un suplente y el guardado explícito de titulares y suplentes.
- Se leyeron las dos respuestas HTML reales de `159740` desde el mismo selector de archivos. La ruta corta activó el mensaje de informe incompleto. La completa generó las cuatro listas con sus cantidades esperadas.
- Se verificó en emuladores la autorización y validación del ID oficial, su guardado y eliminación, y los conflictos de revisión.
