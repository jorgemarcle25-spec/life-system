# LIFE SYSTEM

Tu vida como un RPG de desarrollo personal. Es una PWA instalable en el iPhone: funciona sin conexión, guarda los datos solo en el dispositivo, no usa cuentas ni dependencias externas y no tiene publicidad.

## Por qué PWA y no Swift

El entorno donde se ha construido es Linux, sin Xcode ni compilador de iOS. Como contemplaba el encargo, se ha optado por una PWA. Limitaciones frente a una app nativa:

| Función | PWA en iOS |
|---|---|
| Widgets de pantalla de inicio / bloqueo | ❌ No disponibles para PWA |
| Face ID | ⚠️ Solo mediante WebAuthn (passkey local); previsto para la fase 4 |
| Notificaciones locales programadas | ⚠️ iOS 16.4+ con la app instalada; sin programación en segundo plano fiable |
| Atajos de iOS / modo concentración | ❌ No integrables directamente |
| Calendario de Apple (EventKit) | ⚠️ Solo exportando o importando `.ics` |
| Vibración háptica | ⚠️ iOS 18+ (técnica `<input switch>`) |
| Datos | Locales (localStorage). iOS puede borrarlos si la app no se usa en semanas: exporta copias |

El núcleo (`src/core`) no depende del DOM. Si más adelante quieres la versión nativa en Swift/SwiftUI, su lógica y sus pruebas sirven como especificación exacta para portarla.

## Ejecutar

```bash
npm test
```

```bash
npm start
```

Abre `http://localhost:8080`. Para instalarla en el iPhone hay que servirla por **HTTPS**, por ejemplo con GitHub Pages: abre la URL en Safari, pulsa Compartir y elige «Añadir a pantalla de inicio».

## Arquitectura

```
src/
  core/                 Lógica pura, sin DOM y con pruebas
    dates.js            Fechas locales YYYY-MM-DD (seguras ante cambios de hora)
    recurrence.js       Repeticiones: diaria, laborables, semanal, mensual, intervalo, hasta, excepciones
    progression.js      Fórmula de niveles, rangos, Gold y validación de ajustes
    model.js            Esquema, valores por defecto, migración y validación de misiones e importaciones
    engine.js           Completar/revertir, CRUD, mover, atrasadas, plantillas, categorías, estadísticas, CSV
    store.js            Guardado automático, deshacer (50 pasos), commits atómicos, copias de seguridad
  ui/
    dom.js              Helper h(), iconos, hojas inferiores, diálogos, avisos, vibración háptica
    fx.js               XP flotante y ventanas de «SISTEMA» (nivel, rango, atributo)
    components.js       Fila de misión, barra de XP, insignia de rango, arrastrar entre días
    charts.js           Gráficos SVG propios: barras, línea, radial, calendario de actividad
    taskEditor.js       Crear y editar misiones con validación
    views/              Inicio · Agenda · Objetivos · Progreso · Perfil
  app.js                Navegación, acciones, cambio de día y arranque
sw.js                   Funcionamiento sin conexión
```

### Garantías del sistema de experiencia

- **Fuente única de verdad:** la XP no se guarda como contador. Se calcula sumando el registro `completions`, cuya clave es la ocurrencia (`id` en misiones puntuales, `id@fecha` en recurrentes). Por eso una misma ocurrencia nunca puede sumar dos veces.
- Desmarcar una misión elimina su entrada y revierte la XP exacta. La interfaz bloquea además las dobles pulsaciones.
- Si editas una misión puntual ya completada, su XP se sincroniza con el cambio, sin duplicarse. En las recurrentes, las ocurrencias pasadas conservan la XP que ganaron.
- Eliminar una misión o una categoría conserva la XP ya ganada. Las misiones incumplidas nunca restan.
- Una misión puede tener **varios atributos**: al completarla, cada atributo recibe la XP completa de la misión (tu XP total y el Gold sólo cuentan una vez).
- **Guardado compacto:** al guardar se omiten los campos vacíos (los datos ocupan la mitad) y el historial de deshacer limita su memoria, para que años de uso quepan en el iPhone.
- **Actualizaciones:** al abrir la app se busca una versión nueva y aparece «Actualizar» para recargarla sin cerrar la app.
- **Borrado rápido:** desliza una misión hacia la izquierda para ver «Eliminar» (o deslízala del todo para borrarla al momento), o mantenla pulsada para abrir un menú con Eliminar, Mover y Editar. Siempre se puede deshacer.
- Cada cambio es atómico: si falla una validación, no se guarda nada. Todo se puede deshacer, también con Cmd/Ctrl+Z.
- El Gold se calcula como `floor(XP total / 10)` menos lo gastado, así que los restos se acumulan.

## Fases

- [x] **Fase 1:** arquitectura, almacenamiento, agenda (día por lista y por horas, semana, mes, filtros, arrastrar, duplicar misiones y semanas, plantillas, recurrencias, subtareas, notas, prioridades, atrasadas en modo manual o automático), misiones de 6 tipos, XP, niveles, rangos, Gold acumulado, atributos por categoría con radial, estadísticas reales y exportación/importación en JSON y CSV.
- [x] **Fase 2:** objetivos (por tareas, cuantificables, por tiempo, manuales y por etapas) con hitos e historial, hábitos con calendario, descansos y rachas tolerantes, resúmenes automáticos semanales/mensuales/anuales e historial por atributo.
- [x] **Extra:** misiones rápidas (plantillas que se añaden a un día con un toque desde la Agenda o Inicio) y racha de días perfectos: completar todas las misiones del día varios días seguidos da XP extra creciente (+10 XP por día de racha, tope 150 al día, hitos a los 7, 14, 30, 60, 100 y 365 días). Importes configurables en Perfil → Progresión.
- [x] **Fase 3:** 39 logros en 5 rarezas (común, raro, épico, legendario y mítico; algunos secretos) que dan Gold; Boss Battles con barra de vida (las misiones vinculadas o el avance de un objetivo le quitan vida) y golpe final con recompensa; tienda de recompensas propias con Gold; deshacer al completar un objetivo o derrotar a un Boss; fondo animado, efectos de partículas y banners de logro.
- [x] **Fase 4:** diario con ánimo, energía, gratitud y etiquetas (+15 XP al día) y calendario de ánimo; revisión semanal guiada con nota S–D, victorias, aprendizajes y enfoque de la semana (+100 XP); recordatorios, resumen del día y número en el icono; exportación de misiones al Calendario (.ics); bloqueo con Face ID / código; Vista rápida estilo widget; accesos directos del icono; mensaje diario del Sistema. Los objetivos conseguidos ya se pueden eliminar (conservando o retirando su XP).

  **Límites honestos del iPhone (app web):** las notificaciones sólo llegan con la app abierta o en segundo plano reciente; para avisos fiables, exporta las misiones al Calendario desde *Perfil → Recordatorios*. iOS no permite widgets reales a una app web: se sustituyen por la *Vista rápida* y el número del icono. El bloqueo es una pantalla de privacidad: no cifra los datos.
- [x] **Fase 5:** *Asistente del Sistema* local y sin internet: crea misiones en lenguaje natural («correr 30 min mañana a las 7 difícil»), detecta misiones atrasadas, días sobrecargados, atributos descuidados y objetivos en riesgo, y organiza el día con horas. **Nada se aplica sin pulsar «Aplicar»** y todo se puede deshacer. IA opcional con Claude (desactivada por defecto, con tu propia clave guardada sólo en el dispositivo; el diario sólo se envía si lo permites). Actividad reciente editable (ocultar o retirar registros). Optimización: formateo de fechas memorizado, listas largas paginadas y el guardado de los datos siempre tiene prioridad sobre las copias locales. 62 pruebas automáticas.

  **Sobre la IA opcional:** usa el modelo `claude-opus-5-5` con la API de Anthropic directamente desde el navegador. El SDK oficial (`vendor/anthropic-sdk.js`, generado con esbuild a partir de `@anthropic-ai/sdk`) sólo se descarga si la activas. Se envía un resumen de 7 días de agenda, objetivos y hábitos; nunca se aplican cambios sin tu confirmación.

## Mejoras posteriores

- **Retos diarios del Sistema**: 3 retos nuevos cada día con XP extra (+50 si completas los tres). La XP se concede y se retira sola según el progreso real de hoy, como la racha.
- **Copia de seguridad fuera del iPhone**: aviso en Inicio si llevas 7 días sin exportar una copia a Archivos / iCloud Drive.
- **Sonidos** sintetizados (sin archivos ni red), desactivables en Perfil → Experiencia de uso.
- **Guía de bienvenida** de 6 pantallas, que se puede volver a abrir desde Perfil → Guía del Sistema.
- **Bosses vivos**: cada Boss tiene una criatura única generada por código (6 tipos de cuerpo, cuernos, alas, tentáculos, ojos que parpadean, grietas cuando pierde vida y corona si es Monarca). Ahora tienen vida real: cada misión vinculada les quita tanta vida como XP da (también cada día de una misión que se repite).
- **Boss semanal automático**: aparece cada semana con una vida ajustada a tu ritmo; todas tus misiones y hábitos le hacen daño. Si llega a 0 cae solo; si no, escapa.
- **Repetir todos los días**: interruptor directo en el editor de misiones y botón 🔁 en las misiones rápidas.
- **Buscador de misiones rápidas**: escribe unas letras y añádela con un toque o con Intro; las más usadas salen primero.
- **Diario retirado** de la interfaz (las entradas antiguas se conservan en tus datos y en las copias).
