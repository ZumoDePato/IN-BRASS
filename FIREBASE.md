# Ranking de In Brass con Firebase

Cuentas (correo y contraseña, con recuperación por correo) y ranking de jugadores por puntos de sus escalas.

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
- `players/{uid}`: ficha pública (nombre, puntos, medallas, escalas y mejores tempos). Solo su dueño la escribe.
- `names/{clave}`: reserva el nombre para que no se repita. El nombre no se puede cambiar después.
- Al confirmar una escala en el diario se sube la ficha. Al entrar en otro móvil se recupera el progreso de rangos (se queda el mejor tempo de cada variante).
- El correo nunca se muestra; solo sirve para entrar y recuperar la contraseña.
- Es un ranking por honor: los tempos los apunta cada jugador.
