# Finalizar despiece sin conexión

## Intención
El cajero debe poder finalizar un despiece sin internet. Al volver la conexión se sube solo a la base de datos.

## Objetivos
- Finalizar sin conexión, validando en el dispositivo contra los últimos datos conocidos del lote.
- Mostrarlo como "Pendiente de subir".
- Subirlo completo y una sola vez al volver la conexión.
- No perder capturas: un rechazo del servidor conserva los datos, muestra el motivo y permite reintentar.

## Fuera de alcance
- Ajuste de despieces por el administrador (sigue requiriendo internet).
- Registrar lotes, ventas o turnos sin conexión.
- Iniciar sesión sin conexión.
- En web: abrir o recargar la página sin internet. La app debe estar ya abierta.

## Enfoques considerados
1. **Cola en el dispositivo + función única en la base (elegido).** El envío es atómico e idempotente. Requiere una migración.
2. Cola que repite los tres pasos actuales con ids generados en el dispositivo. Sin función nueva, pero cada paso puede fallar a medias y hay que reconciliar.
3. Librería de sincronización offline (p. ej. PowerSync). Cubre toda la app, pero añade un servicio y es mucho más de lo pedido.

## Diseño

### Datos que se guardan en el dispositivo
Mientras hay conexión, al usar la pantalla de despiece se guarda: catálogo de productos de carne, id del producto CANAL, sucursal del usuario y, del lote activo, kg totales, kg usados, piezas totales y piezas usadas. Sin esos datos del lote no se permite finalizar sin conexión, y se avisa.

### Validación sin conexión
Las mismas reglas actuales (`guardarDespieceEnBD` en `app/entradas/despiece.tsx`): cada corte con producto, cortes no mayores a los kg disponibles, consumo mayor a cero. Los disponibles descuentan también los pendientes en cola.

### Cola
Cada pendiente guarda: id generado en el dispositivo (será el id de `procesos_despiece`), usuario, lote, consumo kg, piezas, cortes y hora real de finalización. Persiste en AsyncStorage y sobrevive a cerrar la app.

Se sube al finalizar, al abrir la app, al volver a primer plano y cada 30 s mientras haya pendientes. Sin dependencia nueva para detectar la red.

### Base de datos
Función `fn_registrar_despiece(p_id, p_lote_id, p_consumo_kg, p_piezas, p_cortes, p_finalizado_at)`:
- Inserta proceso y cortes y lo finaliza en una sola transacción; el trigger actual valida y mueve el stock.
- Si `p_id` ya existe finalizado, responde éxito sin repetir.
- Aplica los mismos permisos que las políticas RLS actuales.

El guardado con conexión usa la misma función, para que haya un solo camino.

### Errores
- Sin red: queda pendiente y se reintenta.
- Rechazo del servidor (turno cerrado, kg insuficientes, captura cerrada): queda marcado con el motivo. No se reintenta solo ni se borra sin acción del cajero. Botones:
  - **Reintentar:** vuelve a subirlo tal cual.
  - **Corregir:** regresa los cortes a la pantalla de despiece para ajustarlos y finalizar de nuevo.
  - **Descartar:** muestra los cortes, pide confirmación y lo elimina.

### Bloqueos con pendientes
- El dispositivo no permite cerrar el turno.
- No permite capturar otro despiece del mismo lote.
- Entradas trata ese lote como ya consumido en esos kg.

## Decisiones tomadas por el diseñador (revisar)
- Un pendiente solo se sube con la sesión del cajero que lo capturó, para que quede como responsable.
- El bloqueo de cierre de turno es solo en el dispositivo que tiene el pendiente: el servidor no sabe de él. Otro dispositivo sí podría cerrar el turno, y el pendiente se rechazaría hasta abrir uno nuevo, quedando registrado en ese turno.

## Pruebas
Autoverificación de la validación y de la cola (idempotencia, rechazo, sin red), y casos nuevos en `docs/pruebas-manuales-despiece.md`.
