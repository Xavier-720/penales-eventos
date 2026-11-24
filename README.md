# Penales por el Llavero

**[▶ Jugá online](https://xavier-720.github.io/penales-por-el-llavero/)** · [Repositorio](https://github.com/Xavier-720/penales-por-el-llavero)

Microjuego de penales para **Las Camisetas de Luifa** (Charata, Chaco): cinco remates, un arquero que se tira al azar y un llavero de premio. Pensado para jugarse en el celular, en una tablet del local o en pantalla completa durante la feria.

![Pantalla de inicio](docs/preview-desktop.png)

| Partida en curso                  | Pantalla de premio              | En el celular                           |
| --------------------------------- | ------------------------------- | --------------------------------------- |
| ![Partida](docs/preview-game.png) | ![Premio](docs/preview-win.png) | ![Mobile](docs/preview-mobile-game.png) |

## Qué incluye

- **Juego completo**: 5 penales, 3 goles para ganar, atajadas, tiros desviados y final con premio o revancha.
- **Arquero con lógica**: elige palo y altura al azar; en el medio cubre las dos alturas, tirado a un costado solo cubre la altura elegida. Los remates altos a los ángulos pueden irse afuera.
- **Sonido sintetizado** con Web Audio API: no hay archivos de audio que descargar. Se puede silenciar desde la portada o durante la partida y se recuerda la preferencia.
- **PWA instalable**: manifiesto, iconos, service worker y precaché con Workbox. Funciona sin conexión después de la primera carga.
- **Responsive de verdad**: retrato, horizontal y modo kiosco a pantalla completa; usa `dvh`, áreas seguras y `container queries`.
- **Accesibilidad**: navegación por teclado, `aria-live`, zonas con etiquetas, foco gestionado, `inert` en las capas de fondo y respeto a `prefers-reduced-motion`.
- **Sin dependencias de UI**: el DOM es estático y chico, así que no se justifica React. La lógica está separada del render y es testeable.

## Stack

| Capa            | Tecnología                                                          |
| --------------- | ------------------------------------------------------------------- |
| Build           | [Vite](https://vite.dev/) (rutas relativas, útil para GitHub Pages) |
| Lenguaje        | [TypeScript](https://www.typescriptlang.org/) estricto, sin `emit`  |
| Estilos         | CSS modular con tokens, `container queries` y media queries         |
| Tests unitarios | [Vitest](https://vitest.dev/) + cobertura V8                        |
| Tests E2E       | [Playwright](https://playwright.dev/) en desktop y mobile           |
| PWA             | [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) + Workbox      |
| Calidad         | ESLint (flat config) + Prettier + GitHub Actions                    |

## Estructura

```
.
├── index.html                 # Entrada HTML y metadatos SEO/OG
├── src/
│   ├── main.ts                # Controlador: DOM, animaciones, timers y eventos
│   ├── game/
│   │   ├── engine.ts          # Lógica pura del juego (testeada)
│   │   ├── audio.ts           # Sonidos Web Audio
│   │   ├── storage.ts         # Preferencias persistentes
│   │   └── engine.test.ts     # 24 tests unitarios
│   ├── styles/                # base, stage, overlays, responsive
│   └── assets/                # logo, fuentes woff2 (todo local)
├── public/                    # favicon, iconos PWA, og-image, robots.txt
├── tests/e2e/game.spec.ts     # Flujo completo en desktop y mobile
├── docs/                      # Capturas usadas en este README
└── .github/workflows/         # CI y despliegue a GitHub Pages
```

## Desarrollo

Requiere Node 20.19+ (hay un `.nvmrc` con Node 22).

```bash
npm install
npm run dev          # servidor local con hot reload
```

Comandos disponibles:

```bash
npm run build        # typecheck + build de producción en dist/
npm run preview      # sirve dist/ para probar el build
npm run typecheck    # TypeScript estricto
npm run lint         # ESLint
npm run format       # Prettier sobre todo el repo
npm run format:check # verifica formato (se usa en CI)
npm test             # tests unitarios
npm run test:coverage
npm run test:e2e     # build + Playwright (desktop y mobile)
npm run check        # typecheck + lint + unit tests + build
```

Si es la primera vez que corrés Playwright en tu máquina:

```bash
npx playwright install chromium
```

## Despliegue en GitHub Pages

1. Subí el proyecto a un repositorio y activá **Settings → Pages → Source: GitHub Actions**.
2. El workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) compila y publica `dist/` en cada push a `main`.
3. El build usa `base: './'`, así que funciona tanto en `usuario.github.io` como en `usuario.github.io/repositorio/`.

Los tags de Open Graph ya apuntan a la URL absoluta de GitHub Pages (`og-image.png`). Si publicás en otro dominio, actualizá `og:url`, `og:image` y `twitter:image` en `index.html`.

También podés publicar con Netlify, Vercel o cualquier hosting estático: solo necesitás servir `dist/`.

## Personalización

- **Reglas del juego**: `RULES` en `src/game/engine.ts` (tiros, goles necesarios, probabilidad de tiro desviado y tiempo de reinicio automático). Si cambiás los tiros, actualizá también los textos en `index.html`.
- **Colores y tipografías**: tokens en `src/styles/base.css`.
- **Marca y premio**: textos en `index.html` y en las plantillas `winTemplate()` / `loseTemplate()` de `src/main.ts`.
- **Logo e iconos**: reemplazá `src/assets/img/logo.*` y los PNG de `public/`. Si cambiás las capturas, actualizá `docs/` y `public/og-image.png`.

El motor (`engine.ts`) no conoce el DOM: por eso las decisiones de cada jugada son deterministas si se le pasa una función `random`, y por eso los tests pueden fijar el azar con `Math.random = () => 0.1`.

## Licencia

[MIT](LICENSE) © Las Camisetas de Luifa.
