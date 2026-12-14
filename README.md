# Mi gym

App web de entrenamiento y nutrición en un solo archivo (`index.html`), sin dependencias ni proceso de compilación.

## Funciones

- **Inicio**: un panel con los entrenos de la semana, las calorías y la proteína de hoy, tu peso y su tendencia, el próximo entreno sugerido y accesos rápidos.
- **Entreno**: tu biblioteca de rutinas y un registro de sesiones (series, kg, repeticiones, esfuerzo percibido y notas) con calendario mensual. Al registrar una sesión, aparecen los pesos que usaste la última vez.
- **Dieta**: un diario de comidas por día con una base de unos 40 alimentos (los macros se calculan por gramos), alimentos recientes para repetirlos rápido, control de agua y objetivos de calorías y macros. Los objetivos se calculan con la fórmula Mifflin-St Jeor según tu perfil y puedes ajustarlos a mano.
- **Progreso**: gráfico de peso corporal (también admite % de grasa y cintura), fuerza por ejercicio con el 1RM estimado (fórmula de Epley), volumen semanal y calorías de los últimos 7 días.
- **Perfil**: datos personales, objetivo, nivel, material, lesiones, preferencias de alimentación y copia de seguridad (exportar y restaurar en JSON).
- **Coach IA** (solo dentro de Claude): un chat de entrenador y nutricionista que conoce tus datos. Puede guardar rutinas, apuntar comidas y crear un plan de dieta. También hay un generador de planes de entrenamiento, un "describe tu comida" que calcula los macros por ti y un consejo del día.

## Uso

Abre `index.html` en el navegador o publícalo con GitHub Pages (Settings → Pages → rama `main`, carpeta raíz).

- **Fuera de Claude** (GitHub Pages o archivo local): los datos se guardan en el `localStorage` del navegador y las funciones de IA se ocultan. Haz copias de seguridad desde Perfil.
- **Dentro de Claude** (como artifact): los datos se guardan en tu cuenta y la IA está disponible.

Los valores nutricionales y los cálculos son estimaciones orientativas y no sustituyen el consejo de un profesional sanitario.
