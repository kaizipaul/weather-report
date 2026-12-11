# Weather Report

Current conditions, the next 24 hours and a week ahead for the places you care about, read like a set of instruments, under a live sky drawn from each city's real weather.

**Version 2.0.0** · [Changelog](CHANGELOG.md) · [Releases](https://github.com/kaizipaul/weather-report/releases)

---

## Features

- **A living sky.** A 3D sky behind the app, drawn from the open city's weather and local time: true sunrise and sunset light, real stars and tonight's moon, storms with lightning inside the clouds, fog and sun rays, rain and snow that blow with the wind, and drops and mist on the glass.
- **Scrub the day.** Drag through the next 24 hours, and the sky, conditions and temperature follow. Solar and lunar eclipses seen from the city are pinned on the timeline.
- **My Locations.** Save places, drag to reorder them, and they refresh every 5 minutes.
- **Forecasts.** An hourly strip and 7 days ahead, with instrument tiles: sun path, wind compass, pressure dial, rain gauge, thermometer, visibility, UV index, and humidity with the dew point.
- **Full screen and slideshow** for big screens, with a 24-hour ruler and frosted or Liquid Glass panels you can tune.
- **Phones.** City sheets grow out of their cards and land back in them.
- **Light and dark themes**, the app's own weather icons, and accessible, keyboard-friendly controls.
- **Private.** Saved places stay in your browser. There's no account and no tracking.

The full list of what's new is in the [changelog](CHANGELOG.md), which the app's About page shows too.

## Data

- [WeatherAPI.com](https://www.weatherapi.com/): current conditions, hourly and 3-day forecasts, sunrise and sunset, and place search.
- [Open-Meteo](https://open-meteo.com/): days 4 to 7 of the forecast, and the land's height for the sky. Data under CC BY 4.0.

## Data backend

A Python backend in [`backend/`](backend/README.md) is the start of Weather Report as a data product. It collects forecasts, history and climate projections from Open-Meteo, MET Norway, the US National Weather Service and WeatherAPI.com, stores them in Postgres with TimescaleDB, and serves a blended forecast over an HTTP API. The app doesn't use it yet.

## Built with

React, Redux Toolkit and React Router; [three.js](https://threejs.org/) for the sky; [UI SDK](https://www.npmjs.com/package/@ui-sdk/react) for accessible components; [glisse](https://www.npmjs.com/package/glisse) for Liquid Glass; [astronomy-engine](https://www.npmjs.com/package/astronomy-engine) for the sun, moon and eclipses; [Lucide](https://lucide.dev/) icons; Geist Sans and Geist Mono. Built with [Vite](https://vite.dev/), tested with [Vitest](https://vitest.dev/), hosted on Netlify.

## Getting started

You need Node 20.19 or newer.

```bash
npm install
```

```bash
npm start
```

The app runs at http://localhost:3000.

| Command | What it does |
| --- | --- |
| `npm start` | Runs the app in development. |
| `npm run build` | Builds the app into `build/`. |
| `npm run preview` | Serves the built app. |
| `npm test` | Runs the tests. |

## Versioning

The app follows [semantic versioning](https://semver.org/). For a release, raise `version` in `package.json` and add a section at the top of [CHANGELOG.md](CHANGELOG.md); a test checks that the two match, and the About page reads the changelog.

## License

[MIT](LICENSE) © Paul Kaizirege
