# Mi gym

App web de entrenamiento y nutrición con **acceso obligatorio por cuenta** (registro e inicio de sesión con email y contraseña). Es una web estática: `index.html` + `config.js`, sin proceso de compilación. Las cuentas y los datos se guardan en [Supabase](https://supabase.com).

## Funciones

- **Acceso**: registro, inicio de sesión, confirmación por email, recuperación de contraseña y cierre de sesión. Sin sesión iniciada no se puede usar la app.
- **Inicio**: un panel con los entrenos de la semana, las calorías y la proteína de hoy, tu peso y su tendencia, el próximo entreno y accesos rápidos.
- **Entreno**: tu biblioteca de rutinas y un registro de sesiones (series, kg, repeticiones, esfuerzo percibido y notas) con calendario mensual.
- **Dieta**: un diario de comidas con una base de alimentos (macros calculados por gramos), alimentos recientes, agua y objetivos de calorías y macros. Los objetivos se calculan con la fórmula Mifflin-St Jeor y puedes ajustarlos a mano.
- **Progreso**: peso corporal (también % de grasa y cintura), fuerza por ejercicio con el 1RM estimado, volumen semanal y calorías de los últimos 7 días.
- **Perfil**: datos personales, objetivo, preferencias de alimentación, copia de seguridad y cierre de sesión.
- **IA**: plan de entrenamiento, plan de dieta, "describe tu comida", consejo del día y chat con el coach. En la web funciona con una Edge Function de Supabase (`supabase/functions/ai`) que llama a Gemini o a Claude con la clave guardada como secreto; solo responde a usuarios con sesión iniciada. Dentro de Claude usa la IA de Claude directamente.

## Puesta en marcha automática (recomendada)

Necesitas [Node.js 18+](https://nodejs.org) y [git](https://git-scm.com). Opcional: [GitHub CLI](https://cli.github.com) con `gh auth login` hecho.

```bash
git clone https://github.com/Adrian-estevez/gym
cd gym
node setup.mjs
```

El script te pide un token personal de Supabase ([créalo aquí](https://supabase.com/dashboard/account/tokens)) y hace el resto:

1. Crea el proyecto `mi-gym` en Supabase, o reutiliza uno que ya tenga "gym" en el nombre.
2. Crea la tabla y las políticas de seguridad (`schema.sql`).
3. Configura las URLs de inicio de sesión para GitHub Pages.
4. Rellena `config.js` con la URL y la clave pública.
5. Activa la IA si quieres: eliges Gemini (con nivel gratuito) o Claude (de pago) y pegas su clave. La clave se guarda como secreto en Supabase y se despliega la función `supabase/functions/ai`.
6. Hace commit y push a GitHub.
7. Activa GitHub Pages (con `gh` o con un token de GitHub que te pedirá).

Al final te da la dirección de la app. La contraseña de la base de datos se guarda en `.supabase-db-password.txt`, que no se sube a GitHub.

## Puesta en marcha manual

1. **Crea un proyecto** gratis en [supabase.com](https://supabase.com) (New project).
2. **Crea la tabla**: ve a *SQL Editor* → *New query*, pega el contenido de [`schema.sql`](schema.sql) y pulsa *Run*.
3. **Configura las URLs de acceso**: en *Authentication* → *URL Configuration*:
   - *Site URL*: `https://adrian-estevez.github.io/gym/`
   - *Redirect URLs*: añade `https://adrian-estevez.github.io/gym/`
4. **Copia las claves**: en *Project Settings* → *API*, copia la *Project URL* y la clave *anon public* en [`config.js`](config.js). No uses nunca la clave `service_role`.
5. **Publica la web**: en GitHub ve a *Settings* → *Pages* → *Deploy from a branch* → `main` / `(root)`. En un par de minutos estará en `https://adrian-estevez.github.io/gym/`.

Por defecto, Supabase pide confirmar el email al registrarse. Puedes desactivarlo en *Authentication* → *Providers* → *Email* → *Confirm email*. El servicio de correo gratuito de Supabase tiene un límite bajo de envíos por hora; para muchos usuarios, configura tu propio SMTP en *Authentication* → *Emails*.

## Más funciones

- **Bloques de entrenamiento**: la rutina del plan cambia cada 6 semanas (configurable de 4 a 12). Hay una cuenta atrás en Inicio y, al llegar la fecha, la app crea sola el siguiente bloque con variantes de ejercicios y otro rango de repeticiones. Se puede cambiar antes o desactivar el cambio automático.
- **Mapa muscular**: cuerpo por delante y por detrás coloreado según las series semanales de cada músculo (registradas o según tu plan), con aviso de los músculos con poco volumen.
- **Comer fuera**: dices dónde vas a comer o pegas la carta y te sugiere 3 opciones que encajan con los macros que te quedan hoy; con IA o con una tabla de opciones habituales.
- **Récords personales**: al guardar un entreno, la app detecta si has superado tu mejor marca en algún ejercicio y lo avisa. En Progreso tienes la lista de récords.
- **Rachas y logros**: días seguidos apuntando comida, semanas cumpliendo tus entrenos, días con tu proteína y 20 logros desbloqueables.
- **Revisión semanal**: resumen de tu semana (entrenos, calorías, proteína, peso, récords) con valoración y ajustes para la siguiente, con IA o con reglas.
- **Fotos de progreso**: se guardan reducidas en tu cuenta; elige dos para compararlas lado a lado.
- **Lista de la compra**: sumada a partir del menú semanal (toda la semana, de hoy al domingo o solo hoy), agrupada por secciones, con casillas y botón para copiarla.
- **Recetas**: la IA explica cómo preparar cada comida del menú con sus ingredientes y cantidades.
- **Escáner de código de barras** (web): usa la cámara y los datos abiertos de [Open Food Facts](https://world.openfoodfacts.org); los productos escaneados se guardan como alimentos propios.

## Instalar como app (móvil y PC)

Mi gym es una app web instalable (PWA): tiene manifest, iconos y un service worker (`sw.js`) que la deja abrir sin conexión.

- **Android (Chrome)**: botón *Instalar app* en la app, o menú ⋮ → *Instalar aplicación*.
- **iPhone (Safari)**: Compartir → *Añadir a pantalla de inicio*.
- **PC (Chrome o Edge)**: botón *Instalar app* en la barra lateral, o el icono de instalar en la barra de direcciones.

## Cómo crea la IA tu rutina y tu dieta

- **Rutina**: la IA lee tu perfil y decide el reparto semanal. Después diseña cada día por separado eligiendo ejercicios de un catálogo adaptado a tu material y al grupo muscular del día, del que se quitan los ejercicios que agravan las lesiones indicadas. Series, repeticiones y descansos según tu objetivo y nivel.
- **Dieta**: menú semanal, distinto cada día de lunes a domingo. La IA elige los alimentos de cada comida según tus preferencias y alergias, y la app ajusta los gramos para cuadrar tus calorías y macros. Puedes pedir cambios para un día concreto o para toda la semana.
- Con la IA del dispositivo cada paso es una petición pequeña con respuesta acotada (JSON con esquema), para que funcione bien incluso con modelos pequeños. Si la IA falla, la app lo dice y puedes reintentar; el generador experto sin IA es un botón aparte.

## Generador experto (sin IA, funciona en cualquier móvil)

En *Entreno → Generar plan* y *Dieta → Plan de dieta* hay un generador que funciona en cualquier dispositivo, al instante y sin conexión:

- **Entreno**: elige el reparto según los días (cuerpo completo, torso/pierna, empuje/tirón/pierna…), los ejercicios según el material, las series y repeticiones según el objetivo y el nivel, y sustituye ejercicios si hay molestias de rodilla, hombro o espalda.
- **Dieta**: monta un menú con la base de alimentos y cuadra las cantidades con tus calorías y macros, respetando preferencias (vegetariano, vegano, sin lactosa, sin gluten, sin pescado).

## IA en el propio dispositivo (gratis, sin claves)

Cualquier usuario puede activar en *Perfil → Inteligencia artificial* una IA que funciona dentro de su navegador con [WebLLM](https://github.com/mlc-ai/web-llm):

- **Móvil**: Qwen3.5 0,8B, unos 0,5 GB de descarga; recomendado en teléfonos.
- **Ligero**: Qwen3.5 2B, unos 1,3 GB de descarga.
- **Potente**: Qwen3.5 4B, unos 2,5 GB de descarga; necesita una gráfica con unos 4 GB de memoria.

Se descarga una sola vez y queda guardado en el navegador. No necesita claves ni servidor, no consume tu cuota y los datos no salen del equipo. Necesita un navegador con WebGPU: Chrome o Edge actualizados en ordenador, Chrome en Android recientes o Safari en iOS 26 o posterior. Las respuestas son más sencillas que las de Gemini o Claude.

## Quién puede usar la IA del servidor

La app es para varias personas, pero tu clave de IA no la puede usar cualquiera:

- **Lista de acceso**: solo los emails que indiques en el script (secreto `AI_ALLOWED_EMAILS`) usan tu clave.
- **Límite diario**: cada uno de ellos tiene un máximo de usos al día (secreto `AI_DAILY_LIMIT`, 30 por defecto).
- **Clave propia**: el resto de usuarios puede añadir su propia clave gratuita de Gemini (o de Claude) en *Perfil → Inteligencia artificial*. Sus peticiones usan su clave, no la tuya.
- Sin acceso ni clave propia, las funciones de IA no aparecen.

Todo se comprueba en el servidor (función `ai`), no en el navegador. Para cambiar la lista o el límite, ejecuta `node setup.mjs` y elige la opción 3 en el paso de IA. Las claves propias de los usuarios se guardan en la tabla `user_ai_keys` de tu proyecto.

## Panel de administración

El administrador (el email que indicas en `setup.mjs`) ve **Administración** en el menú de la app:

- Lista de miembros con nombre, email, fecha de alta, último acceso y usos de IA (hoy y 7 días).
- Por cada miembro: IA **por defecto**, **permitida** (con su propio límite diario) o **bloqueada**, y botón para reiniciar su uso de hoy.
- Ajuste para **usuarios nuevos**: sin IA hasta que la actives, con IA y un límite por defecto, o solo los emails de la configuración inicial.

Todo se guarda en las tablas `ai_access` y `app_settings` (sin acceso desde el navegador) a través de la función `ai`, que comprueba en el servidor que quien lo pide es el administrador. Los entrenos, la dieta y las fotos de cada miembro siguen siendo privados.

## Seguridad

- La clave *anon* es pública por diseño. La protección real la ponen las políticas **RLS** de `schema.sql`: cada usuario solo puede leer y modificar sus propias filas.
- Las contraseñas las gestiona Supabase Auth; la app nunca las guarda.

Los valores nutricionales y los cálculos son estimaciones orientativas y no sustituyen el consejo de un profesional sanitario.
