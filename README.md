# Mi gym

App web de entrenamiento y nutrición con **acceso obligatorio por cuenta** (registro e inicio de sesión con email y contraseña). Es una web estática: `index.html` + `config.js`, sin proceso de compilación. Las cuentas y los datos se guardan en [Supabase](https://supabase.com).

## Funciones

- **Acceso**: registro, inicio de sesión, confirmación por email, recuperación de contraseña y cierre de sesión. Sin sesión iniciada no se puede usar la app.
- **Inicio**: un panel con los entrenos de la semana, las calorías y la proteína de hoy, tu peso y su tendencia, el próximo entreno y accesos rápidos.
- **Entreno**: tu biblioteca de rutinas y un registro de sesiones (series, kg, repeticiones, esfuerzo percibido y notas) con calendario mensual.
- **Dieta**: un diario de comidas con una base de alimentos (macros calculados por gramos), alimentos recientes, agua y objetivos de calorías y macros. Los objetivos se calculan con la fórmula Mifflin-St Jeor y puedes ajustarlos a mano.
- **Progreso**: peso corporal (también % de grasa y cintura), fuerza por ejercicio con el 1RM estimado, volumen semanal y calorías de los últimos 7 días.
- **Perfil**: datos personales, objetivo, preferencias de alimentación, copia de seguridad y cierre de sesión.
- **Coach IA**: solo al abrirla dentro de Claude, donde además se usa tu cuenta de Claude en lugar de Supabase.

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
5. Hace commit y push a GitHub.
6. Activa GitHub Pages (con `gh` o con un token de GitHub que te pedirá).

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

## Seguridad

- La clave *anon* es pública por diseño. La protección real la ponen las políticas **RLS** de `schema.sql`: cada usuario solo puede leer y modificar sus propias filas.
- Las contraseñas las gestiona Supabase Auth; la app nunca las guarda.

Los valores nutricionales y los cálculos son estimaciones orientativas y no sustituyen el consejo de un profesional sanitario.
