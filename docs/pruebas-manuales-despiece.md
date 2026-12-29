# Pruebas manuales: Caja (apertura de turno), entrada de lote y despiece → stock

Pruebas a ejecutar en la app contra la base de **producción** (`fdedmpjbyzcpudbyptar`), que ya tiene aplicada la migración `despiece_stock`.

> **Precaución:** estas pruebas crean turnos, lotes, despieces y movimientos de stock reales. Hazlas en una sucursal de prueba o acuerda con el responsable cómo deshacerlas. No hay forma automática de borrar un turno o un lote desde la app.

## 1. Requisitos previos

- [ ] Un usuario **cajero** con sucursal asignada (`perfiles.sucursal_id` no nulo, `activo = true`).
- [ ] Un usuario **administrador** con sucursal asignada.
- [ ] El producto `CANAL` existe en `productos` (`deleted_at is null`).
- [ ] Los productos de corte (p. ej. PIERNA, LOMO) están en la categoría `carnes` y con `sub_categoria` (sin esto no aparecen en el despiece).
- [ ] Anota la sucursal de prueba y el stock actual de CANAL y de cada corte antes de empezar (consulta SQL en la sección 6).

## 2. Apertura de turno (botón Caja)

| # | Paso | Resultado esperado |
|---|------|--------------------|
| 2.1 | Inicia sesión como cajero. En Inicio, toca **Caja**. | Abre la pantalla "Caja" sin error. |
| 2.2 | Sin turno abierto en la sucursal, deja el fondo vacío. | El botón **Abrir turno** está deshabilitado. |
| 2.3 | Escribe `-5` o `abc` en fondo fijo. | No debe abrir turno. Revisa si el campo acepta el valor; si lo acepta y abre turno, **anótalo como defecto** (la app valida `monto < 0`, pero `abc` se convierte en `NaN`). |
| 2.4 | Escribe `1500.50` y toca **Abrir turno**. | Aparece "Turno abierto" con la fecha; al cerrar el aviso regresa a Inicio. |
| 2.5 | Vuelve a entrar a Caja. | Muestra "Turno abierto" y **no** el formulario. |
| 2.6 | Como un segundo usuario de la **misma** sucursal, intenta abrir turno. | Debe mostrar el turno ya abierto (no crea otro). |
| 2.7 | Fuerza un segundo insert (por ejemplo, abre Caja en otro dispositivo antes de que cargue el estado). | Error "Turno ya abierto" (índice único). La base solo permite un turno abierto por sucursal. |
| 2.8 | Inicia sesión como administrador. Entra a Caja. | Ve el estado de su propia sucursal. |

**Verificación SQL** (solo lectura):
```sql
select id, sucursal_id, usuario_id, estado, fondo_fijo_inicial, fecha_apertura
from public.turnos order by fecha_apertura desc limit 5;
```

## 3. Registro de lote de entrada (canales → stock CANAL)

| # | Paso | Resultado esperado |
|---|------|--------------------|
| 3.1 | Entradas → nuevo lote. Registra un canal con peso, completa el flujo hasta **Confirmar** en lotes-entrada. | El lote se guarda; la app avanza a despiece. Sin error. |
| 3.2 | Revisa stock de CANAL en la sucursal. | Sube en `cantidad_canales` del lote (ver SQL). |
| 3.3 | Revisa `inventario_log`. | Existe un movimiento `entrada_canal` con `referencia_id` = id del lote y `turno_id` del turno abierto. |
| 3.4 | Cierra la app por completo y vuelve a abrirla. Continúa el lote en Despiece. | El despiece sigue asociado al lote (el id se conserva). |
| 3.5 | Registra un lote **sin turno abierto**. | El lote se guarda, pero el movimiento `entrada_canal` queda con `turno_id = null`. Anótalo: ¿debe bloquearse sin turno? (decisión pendiente). |
| 3.6 | Usuario de una sucursal distinta selecciona otra sucursal en el lote. | Anota el comportamiento: el lote usa la sucursal elegida en el formulario, no la del usuario. |

**Verificación SQL:**
```sql
select id, cantidad_canales, sucursal_id, pesos_canales, created_at
from public.lotes_entrada order by created_at desc limit 3;

select producto_id, cantidad, tipo_movimiento, turno_id, referencia_id, created_at
from public.inventario_log where tipo_movimiento = 'entrada_canal'
order by created_at desc limit 5;
```

## 4. Despiece: captura de cortes

| # | Paso | Resultado esperado |
|---|------|--------------------|
| 4.1 | En Despiece, elige categoría → corte → peso (sin tara) → **No** a tara. | El registro aparece en la lista con su peso. |
| 4.2 | Agrega un corte con tara (elige item de tara y cantidad). | El registro muestra la tara; el peso neto es bruto − tara × cantidad. |
| 4.3 | Edita un registro y cambia el peso. | Se actualiza la lista; no se duplica. |
| 4.4 | Elimina un registro. | Desaparece de la lista. |
| 4.5 | Captura peso `0` o vacío. | Muestra "Ingresa un peso válido". |
| 4.6 | Cierra la app a mitad de la captura y vuelve. | Los registros capturados siguen ahí (persistencia local). |

Nota: los registros viven en el dispositivo hasta finalizar. Nada se guarda en la base antes de finalizar.

## 5. Finalizar despiece (escritura en base)

Antes de cada caso, toma nota del stock de CANAL y de los cortes (sección 6).

### 5.1 Caso feliz
- Lote con canales con peso total en `pesos_canales` (p. ej. 80 kg), 2 canales.
- Cortes que sumen **menos o igual** al peso del canal (p. ej. 78 kg → merma 2 kg).
- Toca **Finalizar despiece** y confirma.

Esperado:
- Mensaje "Despiece enviado correctamente" y regreso a Inicio.
- CANAL baja en 2 pzas (`despiece_salida`).
- Cada corte sube en su peso en kg (`despiece_entrada`).
- Un movimiento `merma` con 2 kg (solo kardex).
- Proceso en `finalizado` con `finalizado_at`.

### 5.2 Finalizar dos veces
- Intenta de nuevo finalizar el mismo lote desde el dispositivo (si la app lo permite).

Esperado: el stock **no** se duplica (el trigger solo actúa al pasar a `finalizado`).

### 5.3 Merma negativa
- Cortes que pesen más que el canal (p. ej. cortes 78 kg, canal 70 kg).

Esperado: mensaje de error con los kg; **no** se finaliza; stock sin cambios.

### 5.4 Canales insuficientes
- Descontar más canales de los que hay en stock (p. ej. 50 pzas con 10 disponibles).

Esperado: error "Stock de canales insuficiente"; stock sin cambios.

### 5.5 Sin turno abierto
- Cierra el turno de la sucursal (directo en base, solo para la prueba) y finaliza.

Esperado: error "No hay un turno abierto en la sucursal…"; no finaliza. Reabre el turno después.

### 5.6 Sin conexión
- Activa modo avión y finaliza.

Esperado: mensaje de error de red; el despiece **no** queda finalizado; al reintentar con conexión, finaliza una sola vez. Anota qué pasa realmente: si la app reintenta sola o no.

### 5.7 Cortes sin producto en catálogo
- Si un corte tiene nombre que no existe en `productos`, o se eliminó.

Esperado: error "Un corte no tiene producto asociado en el catálogo."

### 5.8 Permisos
- Con el usuario cajero, finaliza un despiece de su sucursal.

Esperado: funciona.
- Intenta (por SQL o con otra sucursal si la app lo permite) registrar en una sucursal ajena.

Esperado: rechazado por RLS.

## 6. Verificación SQL de stock (solo lectura)

```sql
-- Stock por sucursal y producto (CANAL y cortes)
select s.sucursal_id, p.nombre, s.stock_actual
from public.stock_sucursal s join public.productos p on p.id = s.producto_id
where s.sucursal_id = '<SUCURSAL_ID>'
order by p.nombre;

-- Kardex del despiece
select i.created_at, p.nombre, i.cantidad, i.tipo_movimiento, i.referencia_id
from public.inventario_log i join public.productos p on p.id = i.producto_id
where i.referencia_id = '<PROCESO_ID>'
order by i.created_at;

-- Estado del proceso
select id, lote_id, estado, peso_padre_kg, cantidad_padre_usada, finalizado_at
from public.procesos_despiece order by fecha_proceso desc limit 5;

-- Ningún stock negativo
select count(*) from public.stock_sucursal where stock_actual < 0;  -- debe ser 0

-- stock_general = suma de sucursales
select g.producto_id, g.stock_actual, sum(s.stock_actual) as suma
from public.stock_general g join public.stock_sucursal s using (producto_id)
group by g.producto_id, g.stock_actual
having g.stock_actual <> sum(s.stock_actual);  -- debe devolver 0 filas
```

## 7. Administrador: consulta de stock

| # | Paso | Resultado esperado |
|---|------|--------------------|
| 7.1 | Como administrador, consulta productos. | El stock visible coincide con `stock_general`/`stock_sucursal` (anota si la pantalla de consultas usa `productos.stock_actual`, que ya no existe). |

## Sin conexión (despiece)

Requiere la migración `registrar_despiece` aplicada. En web, la app debe estar ya abierta antes de cortar la red.

| # | Paso | Resultado esperado |
|---|------|--------------------|
| SC.1 | Abre Despiece con red, activa modo avión, captura cortes y finaliza. | "Pendiente de subir"; la tarjeta aparece en Entradas. |
| SC.2 | (Nativo) Cierra y reabre la app sin red, con la sesión abierta hace menos de 1 h. | La tarjeta sigue ahí; Despiece muestra cortes y lote. |
| SC.3 | Intenta otro despiece del mismo lote, "Finalizar lote" y cerrar turno. | Los tres se bloquean. |
| SC.4 | Recupera la red y espera hasta 30 s. | La tarjeta desaparece; hay un solo proceso en `procesos_despiece` y el stock sube una vez. |
| SC.5 | Finaliza sin red; desde otro dispositivo consume kg del mismo lote; reconecta. | Tarjeta con el motivo y botones Reintentar, Corregir, Descartar. |
| SC.6 | Corregir, sal sin finalizar. Luego corrige y finaliza. | Al salir la tarjeta sigue intacta; al finalizar se sube con los pesos nuevos. |
| SC.7 | Descartar un rechazado. | Muestra los cortes, pide confirmación y vuelve a habilitar Despiece. |
| SC.8 | Sin red, toca "Finalizar" varias veces seguidas. | Se ve "Verificando..."; queda un solo pendiente. |
| SC.9 | Cierra la app mientras dice "Guardando..." y reábrela. | Los cortes aparecen solo como pendiente, no como captura nueva. |
| SC.10 | Con un pendiente de un cajero, inicia sesión como administrador en el mismo dispositivo y descártalo en Inicio. | Puede cerrarse el turno; al volver el cajero, Despiece está habilitado. |

## 8. Regresión (lo que no debe romperse)

- [ ] Login y cierre de sesión.
- [ ] Entradas: flujo completo de lote sin despiece (peso canal, personas de carga).
- [ ] Consultas → Lotes, Productos: cargan sin error.
- [ ] Consultas → Perfiles y Sucursales (solo administrador): cargan; cajero no los ve.
- [ ] Mi perfil desde el header: cambiar nombre y foto.

## 9. Registro de resultados

| ID | Resultado (OK / FALLA / N/A) | Observaciones | Fecha | Quién |
|----|------------------------------|---------------|-------|-------|
| 2.1 | | | | |
| 2.4 | | | | |
| 3.1 | | | | |
| 4.2 | | | | |
| 5.1 | | | | |
| 5.3 | | | | |
| 5.4 | | | | |
| 5.5 | | | | |
| 5.6 | | | | |
| 8 | | | | |

## 10. Decisiones pendientes que estas pruebas deben confirmar

1. Si un lote puede registrarse sin turno abierto (caso 3.5).
2. Si el lote debe usar la sucursal del usuario en lugar de la elegida en el formulario (caso 3.6).
3. Comportamiento sin conexión al finalizar (caso 5.6).
4. Cierre de turno: todavía no existe en la app.
