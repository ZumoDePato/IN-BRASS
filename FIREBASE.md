# Ranking de In Brass con Firebase

Al abrir la app hay que entrar o crear cuenta (correo y contraseña, con recuperación por correo). Todo el progreso se guarda en la cuenta y se recupera en cualquier móvil. Todos los jugadores salen en el ranking salvo los que activan el modo oculto.

## Puntos

Cada escala con rango suma: Madera 1 · Bronce 2 · Plata 4 · Oro 8 · Platino 16 · Diamante 32 · Cromático 64.

## Montarlo (una vez)

1. Entra en <https://console.firebase.google.com> → **Agregar proyecto** → nombre `in-brass` (Google Analytics no hace falta).
2. **Authentication** → Comenzar → **Correo electrónico/contraseña** → Habilitar → Guardar.
   - En *Plantillas* puedes poner el idioma en español para el correo de recuperar contraseña.
3. **Authentication → Configuración → Dominios autorizados** → Agregar dominio → `zumodepato.github.io`.
4. **Firestore Database** → Crear base de datos → ubicación en Europa (por ejemplo `europe-southwest1`, Madrid) → **modo producción**.
5. **Firestore Database → Reglas** → borra lo que haya, pega el contenido de [`firestore.rules`](firestore.rules) → **Publicar**.
6. **⚙️ Configuración del proyecto → Tus apps** → icono web `</>` → nombre `In Brass` (sin Hosting) → copia el bloque `firebaseConfig` en [`firebase-config.js`](firebase-config.js).

## Cómo funciona

- `cuenta.js`: inicio de sesión, ranking y guardado en la nube. Se carga como módulo desde `index.html` y usa lo que el diario expone en `window.DIX`.
- `saves/{uid}`: privado. Nombre, modo oculto y copia de todo lo que la app guarda en el móvil (claves `campana*`, `trumpetpro`, `ingroup-*`). Al entrar gana la copia más reciente (la del móvil o la de la nube).
- `players/{uid}`: ficha pública del ranking (nombre, puntos, medallas y escalas). No existe si el jugador está en modo oculto.
- `names/{clave}`: reserva el nombre para que no se repita. El nombre no se puede cambiar después.
- La app mira cada pocos segundos si ha cambiado algo y lo sube. Al cerrar sesión se borra el progreso del móvil (queda en la nube).
- No se suben las grabaciones ni los PDF propios (van en IndexedDB y pesan demasiado).
- El correo nunca se muestra; solo sirve para entrar y recuperar la contraseña.
- Es un ranking por honor: los tempos los apunta cada jugador.
