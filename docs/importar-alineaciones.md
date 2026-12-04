# Piloto de importación de alineaciones

El piloto parte de `origin/develop` en `54e626d4c23df5f77d0ae9b24a057e768bce33a0`.

1. En el detalle del partido, abre **Editar información**, registra el **ID oficial de Liga MX** y guarda. El valor es el `idPartido` del informe arbitral.
2. En **Alineaciones**, pulsa **Importar alineaciones**. La aplicación consulta Liga MX y muestra el borrador directamente en la tarjeta.
3. Revisa las listas de local y visitante. El piloto vincula automáticamente coincidencias únicas de equipo, dorsal y nombre. Para resolver un conflicto, selecciona explícitamente un jugador de ese equipo. Usa **Dar de alta** si el jugador aún no está registrado.
4. Pulsa **Guardar Alineaciones** para publicar ambos equipos, o **Cancelar importación** para descartar el borrador. Si guardaste un alta, el jugador queda registrado en el plantel.

El borrador exige 11 titulares y una lista de suplentes para cada equipo. El alta desde el borrador envía solo el plantel al guardado administrativo. El guardado explícito utiliza el control de revisiones existente. Si llegan nuevas alineaciones publicadas durante la revisión, el piloto pide volver a importar.

## Consulta oficial

El 4 de diciembre de 2026 se compararon ambas rutas de Monterrey–Guadalajara. La ruta corta mostró el partido y cuatro listas vacías. La ruta completa devolvió 11 titulares y 10 suplentes por equipo. Los registros aparecen en `#titulares_infa` y `#suplentes_infa`, con el nombre en `h3.nombre` y el dorsal en `strong.numero`. [Ruta corta](https://ligamx.net/cancha/informeArbitral/159740) · [Ruta completa](https://ligamx.net/cancha/informeArbitral/159740/eyJpZENsdWJsb2NhbCI6IjE0IiwiaWRDbHVidmlzaXRhIjoiNyJ9)

El navegador llama a la función de lectura `importLigaMxLineups`. La función comprueba el permiso administrativo, lee el partido guardado y construye la URL oficial con `idPartido` y los IDs de local y visitante como cadenas en JSON codificado en Base64. Los IDs de los 18 clubes se tomaron de los enlaces a sus fichas oficiales. [Directorio de Liga MX](https://ligamx.net/)

Cada clic realiza un GET al dominio fijo de Liga MX. La función rechaza redirecciones y devuelve únicamente dorsales, nombres y roles, junto con la identidad del partido. El flujo de prueba usa el emulador de Functions. Para activar el botón en producción se necesita publicar la nueva función y la interfaz.

La disponibilidad antes del inicio no se midió con esta consulta de un partido concluido. Si Liga MX cambia la estructura del informe, habrá que revisar los selectores.

## Verificación

- Las pruebas del navegador cubren sesiones con y sin permiso administrativo, ausencia de ID, informe incompleto, borrador, cancelación, conflicto de dorsal y nombre, coincidencia ambigua, alta de un suplente y guardado explícito de ambos equipos.
- Las pruebas del lector cubren la ruta exacta, el ID y los clubes del informe, las cuatro listas, respuestas inesperadas y el límite de tamaño.
- Los emuladores verifican el rechazo de sesiones sin permisos y la validación del partido solicitado. Con `CHECK_LIGA_MX_REPORT=159740`, la misma prueba realiza un GET real y comprueba las cantidades, los dorsales y la ausencia de escrituras en el partido de prueba.

```sh
node --test functions/test/official-lineups.test.mjs
CHECK_LIGA_MX_REPORT=159740 firebase emulators:exec --project demo-ligamx-lineups --only auth,database,functions 'node functions/test/callable-emulator.mjs'
```
