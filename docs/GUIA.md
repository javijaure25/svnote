# Guía de uso de SVNote

SVNote es un cuaderno de laboratorio para química orgánica. Esta guía es para quien lo abre por
primera vez. Para instalarlo, mira [INSTALL.md](INSTALL.md) (en inglés). English version:
[GUIDE.md](GUIDE.md).

> Las capturas de pantalla irán donde pone **[Captura: …]**.

---

## 1. Abrir SVNote

- Haz doble clic en **`SVNote.exe`** (el icono negro con «SVN»), dentro de la carpeta `SVNote` (en el
  disco USB o en el ordenador). Es el único icono que hace falta. Funciona aunque el disco cambie de
  letra (E:, F:…).
- Si el antivirus del trabajo bloquea `SVNote.exe`, abre **`app\SVNote.bat`**: hace lo mismo, pero
  se ve un momento una ventana negra.
- Se abre el navegador con SVNote. Si ya estaba abierto, solo se abre otra pestaña.
- Si SVNote está en el servidor del laboratorio, no hay que abrir nada: escribe en el navegador la
  dirección que te den, por ejemplo `http://ordenador-del-lab:3001`.

**[Captura: carpeta SVNote con el icono SVNote.exe]**

## 2. Crear el laboratorio e invitar a gente

1. La primera vez, SVNote pide crear la cuenta del **administrador**: tu nombre, tu correo y una
   contraseña. Con esa cuenta se crea el laboratorio.
2. Para invitar a alguien: menú del usuario (tu inicial, arriba a la derecha) → **Administración**
   → **Usuarios** → **Invitar**.
3. Escribe su correo, elige el rol y el idioma:
   - **Administrador:** todo, y además invita y gestiona a la gente.
   - **Miembro:** crea y edita sus reacciones; ve y comenta las de todos.
   - **Invitado:** solo ve y comenta.
4. Pulsa **Abrir mi programa de correo**: se abre tu correo con el mensaje y el enlace ya escritos.
   También puedes **Copiar enlace** y mandarlo como quieras.
5. El enlace sirve una vez y caduca a los 7 días. La persona elige su nombre y su contraseña.

**[Captura: Administración → Usuarios → Invitar]**

## 3. Crear una carpeta y una reacción

- En la barra lateral, **Nueva carpeta** crea una carpeta (un proyecto). Ponle nombre.
- Dentro de la carpeta, **Nueva reacción** crea una página de reacción. Ponle título arriba.
- Puedes meter carpetas dentro de carpetas y arrastrar las páginas para ordenarlas.
- Cada reacción recibe un **lote** (batch) con tu prefijo, por ejemplo `AL-012`. No se repite.

**[Captura: barra lateral con una carpeta y una reacción]**

## 4. Dibujar la estructura en Ketcher

1. En la reacción, pulsa **Editar estructura (Ketcher)**.
2. Dibuja los reactivos, la flecha y los productos. También puedes pegar un SMILES o abrir un
   archivo .mol.
3. Al cerrar Ketcher, el esquema queda en la página. Cada molécula se puede pulsar para ver sus
   pestañas (caracterización, RMN…).

**[Captura: Ketcher con una reacción dibujada]**

## 5. Apuntar reactivos y cantidades

- En la pestaña **Datos de reacción**, cada molécula del dibujo tiene su fila. Añade las que
  falten (catalizador, base, disolvente…).
- Para cada fila: nombre, peso molecular, cantidad y unidad (mg, g, mL, µL o mmol) y su papel
  (reactivo, catalizador, disolvente, producto…).
- Marca el **reactivo limitante**: SVNote calcula los mmol y los equivalentes.
- En el producto, apunta lo **obtenido**: SVNote calcula el rendimiento.
- Temperatura, tiempo y otras condiciones van en **Condiciones**.

**[Captura: tabla de reactivos con el limitante marcado]**

## 6. Añadir ejecuciones con su lote

- Cada vez que haces la reacción otra vez, crea una **ejecución** nueva: **Repetir reacción
  (nueva ejecución)**. Copia la tabla y le da un **lote nuevo**.
- Cambia lo que haya cambiado (cantidades, disolvente, temperatura) y el obtenido.
- Las ejecuciones se pueden comparar: lo que cambia sale marcado y la de mejor rendimiento lleva ★.
- Cuando una ejecución está terminada, puedes **Cerrar y firmar**: ya nadie la puede cambiar.

**[Captura: lista de ejecuciones con sus lotes]**

## 7. Pegar la caracterización

- Pulsa el producto en el esquema y abre la pestaña **Caracterización**.
- Rellena Rf, punto de fusión, [α]D, aspecto… y el HRMS: elige el ion y SVNote calcula la fórmula
  y la masa; tú pones la encontrada.
- En la pestaña de **RMN**, pega el texto de los desplazamientos tal como sale en tu informe.

**[Captura: pestaña Caracterización con HRMS]**

## 8. Subir ficheros y abrirlos con el programa de siempre

- En la pestaña de cada técnica (RMN, IR, HPLC, EM…) o en **Adjuntos y espectros**, sube el
  fichero o la carpeta entera que te da el equipo.
- SVNote reconoce el tipo y lo guarda junto a la reacción.
- Con **Abrir con…** se abre en el programa que usas siempre (MestReNova, TopSpin…). Si cambias
  algo y lo guardas, SVNote guarda la versión nueva.

**[Captura: fichero adjunto con el botón Abrir con…]**

## 9. Buscar por nombre y por estructura

- **Ctrl+K** abre el buscador rápido: páginas, acciones y moléculas.
- El **Buscador de moléculas** busca en todo el laboratorio:
  - por nombre o fórmula (sin importar mayúsculas ni tildes);
  - por estructura: dibújala y elige **Subestructura**, **Estructura exacta** o **Similitud**.
- En **Inventario → Compuestos sintetizados** salen todos los productos con su lote, fórmula,
  peso molecular, autor y reacción, con la misma búsqueda.

**[Captura: Buscador de moléculas con una búsqueda por subestructura]**

## 10. Consultar las reacciones de otros

- En la barra lateral, la sección **Laboratorio** muestra a cada persona y sus reacciones.
- Las páginas de otros se ven enteras, pero no se pueden cambiar. Sí se pueden **comentar**.
- Con **Usar como base** copias una reacción ajena a tus páginas, como punto de partida.

**[Captura: sección Laboratorio de la barra lateral]**

## 11. Cerrar bien el programa

- Menú del usuario (arriba a la derecha) → **Cerrar SVNote**.
- SVNote guarda lo pendiente, espera a que todo esté escrito y se apaga. Al final verás «Ya puedes
  cerrar esta pestaña».
- Si otra persona del laboratorio lo tiene abierto, SVNote te avisa antes.
- Si solo cierras el navegador, la versión del USB se apaga sola a los 5 minutos. Espera ese tiempo
  antes de desenchufar el disco, o usa **Cerrar SVNote**.

**[Captura: confirmación de Cerrar SVNote]**

---

## Tus datos

- Todo se guarda en la carpeta `datos`, como ficheros JSON. No hay base de datos ni servicios
  externos.
- Para una copia de seguridad: **Ajustes → Hacer copia**, o copia la carpeta `datos` entera con
  SVNote cerrado.
- Al cerrar con **Cerrar SVNote** (menú del usuario) se hace sola una copia en `copias`. Se
  guardan las 10 últimas; las que haces tú con **Hacer copia** no se borran nunca. Si una copia
  falla, el motivo queda en `errores-copias.txt`, junto a la carpeta `copias`.
