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

## Puesta en marcha (unos 10 minutos)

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
