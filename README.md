# Nebus
Nebus is a daily constellation puzzle for Reddit (Devvit Web, React, canvas). Every sky is generated from a seed and checked by a solver, so each puzzle has exactly one solution.

## Devvit React Starter

A starter to build web applications on Reddit's developer platform

- [Devvit](https://developers.reddit.com/): A way to build and deploy immersive games on Reddit
- [Vite](https://vite.dev/): For compiling the webView
- [React](https://react.dev/): For UI
- [Hono](https://hono.dev/): For backend logic
- [Tailwind](https://tailwindcss.com/): For styles
- [TypeScript](https://www.typescriptlang.org/): For type safety

## Getting Started

> Make sure you have Node 22 downloaded on your machine before running!

1. Run `npm create devvit@latest --template=react`
2. Go through the installation wizard. You will need to create a Reddit account and connect it to Reddit developers
3. Copy the command on the success page into your terminal

## Commands

- `npm run dev`: Starts a development server where you can develop your application live on Reddit.
- `npm run build`: Builds your client and server projects
- `npm run deploy`: Uploads a new version of your app
- `npm run launch`: Publishes your app for review
- `npm run login`: Logs your CLI into Reddit
- `npm run type-check`: Type checks, lints, and prettifies your app


## Credits

Constellation lines and star magnitudes come from [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn (BSD-3-Clause).

Fonts, served locally from `public/fonts` and licensed under the [SIL Open Font License 1.1](https://openfontlicense.org):

- [Space Grotesk](https://github.com/floriankarsten/space-grotesk) by Florian Karsten
- [Inter](https://github.com/rsms/inter) by Rasmus Andersson
- [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) by JetBrains

Font files obtained through [Fontsource](https://fontsource.org).