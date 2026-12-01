# La compra

Lista de la compra de casa, compartida y en tiempo real. Web estática (GitHub Pages) que se instala en el iPhone como una app, con Firebase (inicio de sesión + Firestore).

- **Lista** agrupada por pasillos del súper (fruta, panadería, carne, lácteos…), con la categoría detectada sola.
- **Añadir** escribiendo abajo: `2 leche`, `leche x2`, `500 g de carne`… Sugerencias mientras escribes y «Lo de siempre» con lo que más añadís.
- Cada cosa lleva **quién la añadió y cuándo**, en pequeño.
- Toca el círculo para marcarla como comprada (pasa a «En el carro»); toca el nombre para editar cantidad, nota o categoría; **desliza a la izquierda** para quitarla (con deshacer).
- **Terminar compra** vacía el carro y lo deja apuntado.
- **Historial** por días de todo lo que se añade, compra, edita o quita, filtrable por tipo o por persona, con botón para volver a añadir.
- **Sin cobertura** (en el súper) sigue funcionando: los cambios se suben solos al volver la conexión.
- **Modo pantalla** (`…/#pantalla`): vista horizontal en columnas con reloj y últimos movimientos, para el móvil-kiosko.
- Prueba sin Firebase: abre `…/?demo` (datos de ejemplo guardados solo en ese navegador).

## Usuarios

`diego`, `marina` y `servidor` (el móvil del kiosko). En Firebase son usuarios de correo/contraseña con estos correos (no hace falta que existan de verdad, Firebase no envía nada):

| Usuario | Correo en Firebase Authentication |
|---|---|
| Diego | `diego@listacompra-6e108.firebaseapp.com` |
| Marina | `marina@listacompra-6e108.firebaseapp.com` |
| Servidor | `servidor@listacompra-6e108.firebaseapp.com` |

Se cambian en `js/firebase-config.js` (`USUARIOS`).

## Configurar Firebase (una vez)

1. **Authentication → Método de acceso → Correo electrónico/contraseña → Activar.**
2. **Authentication → Usuarios → Agregar usuario**: crea los tres de la tabla, cada uno con su contraseña. Apunta el **UID** de cada uno.
3. **Authentication → Configuración → Acciones del usuario**: desmarca *Habilitar la creación (registro)*, para que nadie más pueda crearse cuenta.
4. **Authentication → Configuración → Dominios autorizados → Agregar dominio**: `diegop64.github.io`.
5. **Firestore Database**: si no está creada, *Crear base de datos* (modo producción, región europea). Si la creaste con un identificador distinto de `(default)`, ponlo en `FIRESTORE_DB` de `js/firebase-config.js`.
6. **Firestore → Reglas** → pega esto, cambia los tres UID y pulsa *Publicar*:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       function dentro() {
         return request.auth != null
           && request.auth.uid in ['UID_DIEGO', 'UID_MARINA', 'UID_SERVIDOR'];
       }
       match /listaCompra/{id} {
         allow read, write: if dentro();
       }
       // El historial solo se puede ampliar: nadie puede editarlo ni borrarlo desde la app
       match /historialCompra/{id} {
         allow read, create: if dentro();
       }
       match /{document=**} {
         allow read, write: if false;
       }
     }
   }
   ```
7. **⚙ Configuración del proyecto → General → Tus apps**: si no hay app web, crea una (icono `</>`). Copia `apiKey`, `messagingSenderId` y `appId` en `js/firebase-config.js`.

Estos valores no son secretos (van en cualquier web con Firebase). La protección real es el inicio de sesión y las reglas: sin una de las tres cuentas no se puede leer ni escribir nada.

## Publicar en GitHub Pages

```bash
cd F:\mobile-rapsberry\listaComprar
git add .
git commit -m "Lista de la compra"
git push -u origin main
```

En GitHub: **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)` → Save**. En un par de minutos estará en `https://diegop64.github.io/listaComprar/`.

## Instalarla en el iPhone

Abre la dirección en **Safari** → botón Compartir → **Añadir a pantalla de inicio**. Se abre a pantalla completa como una app y recuerda la sesión.

## En el móvil-kiosko

La app `compra` del kiosko abre `…/#pantalla` y entra sola como `servidor` con la contraseña guardada en el panel (sección *Lista de la compra*). Necesita JavaScript: en la app **Termux:GUI** activa JavaScript de forma global para que no lo pregunte cada vez.

## Actualizar

1. Cambia lo que quieras.
2. En `sw.js` sube `VERSION` (`v1` → `v2`) para que los móviles cojan la versión nueva.
3. `git commit` y `git push`.

**SDK de Firebase** (`vendor/firebase.js`, versión 13.4.0, sin CDN): para regenerarlo, `npm i firebase esbuild` y `npx esbuild tools/firebase-entry.js --bundle --format=esm --minify --platform=browser --target=es2020 --legal-comments=none --outfile=vendor/firebase.js`.

## Datos

```
listaCompra/{id}      nombre, cantidad, nota, categoria, estado ("pendiente" | "comprado"),
                      creadoPor, creadoPorId, creadoEn, compradoPor, compradoEn, actualizadoEn
historialCompra/{id}  tipo ("añadido" | "comprado" | "desmarcado" | "editado" | "eliminado" |
                      "restaurado" | "compra"), articulo, cantidad, categoria, quien, quienId,
                      cuando, detalle?, articulos? (en "compra")
```
Cada cambio escribe el artículo y su línea de historial a la vez (en un mismo lote).
