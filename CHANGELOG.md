# Changelog

Every release of Weather Report. The About page in the app reads this file.

## 2.0.1 — 9 December 2026

Scrub the day can play the day for you.

### Scrub the day

- **Play and pause.** A Play button beside Now on a city's details, and inside the clock on the full screen ruler, runs the day forward from wherever you are.
- **Space plays and pauses** in full screen.
- **Slows for eclipses.** Playback crawls through the peak so you can watch it.
- **Takes your lead.** Dragging, scrolling or keys pause it, and Now stops it and goes back.
- **Gentle with reduced motion.** It steps an hour at a time instead of sweeping.
- **Playback speed** in Settings: Slow, Normal or Fast (48, 24 or 12 seconds for the day).

### Fixes

- **Small notes stay readable on the sky.** The note under Show my own sky and the refresh status take the sky's light or dark text, and frost keeps clear of them.
- **Night after sunset.** In the hour after sunset, Scrub the day painted the whole day ahead as daytime. It now shows the night until sunrise.
- **Frost thaws when you change city.** A city opened from the sidebar's saved list now moves the sky too, so the frost of a cold city clears for a warm one. It melts in a few seconds, even on slower devices: the fine frost goes first, the feathers turn to a wet film and clear. Frost now takes hold in the corners first and breathes, swelling out of them and drawing back; it creeps in and melts smoothly, with no ripples running through it, and costs far less to draw while it changes; its feathers bow and branch like fern frost, frozen droplets show as pale beads of ice, the small stars at its edge fade in with the frost round them, and its relief shading no longer breaks into blocks on some graphics cards.

## 2.0.0 — 9 December 2026

A rebuild from the ground up: a live sky drawn from each city's real weather, frosted and liquid glass over it, full screen and slideshow views for big screens, and Scrub the day to look ahead through the next 24 hours.

### The sky

- **A living sky behind the app.** Drawn in 3D from the city's weather and local time, and it follows whichever city you open.
- **Real light.** A physically based atmosphere with true sunrise and sunset colours, a film grade, and bloom from the sun.
- **Night.** A long-exposure star field from a real catalogue, the moon in tonight's phase with its own rise and set, and the glow of the city on low cloud.
- **Storms.** Volumetric thunderclouds with lightning inside them, and thunder after each flash if you turn sound on.
- **Fog and sun rays.** Fog lit through itself, light shafts under the cloud, and crepuscular rays where cloud breaks up the sun.
- **Rain and snow.** Falling in three depths, blowing with the city's wind and gusts, with distant showers hanging from the clouds.
- **Weather on the glass.** Beads, runners and wet trails in the rain, and mist from the humidity and temperature.
- **Smooth from city to city.** The wind, moon, stars and the mist on the glass ease over when you change city.
- **The browser's edges** are painted in the sky's colours.
- **Fits the device.** Quality steps down on slower devices, the first paint is a golden-hour sky while the real one loads, and the sky comes back on its own if the graphics card resets.
- **Sky lab** (in Labs): weather presets, land and water scenes, and extra render effects to try.

### Scrub the day

- **See ahead.** Drag through the next 24 hours on a city's details, and the sky, conditions and temperature follow.
- **A loupe on the day.** The pill opens into a magnifier over graduated marks, with the hours labelled along the window.
- **The real sun and moon** ride along with the time you scrub to.
- **Eclipses.** Solar and lunar eclipses seen from the city, partial ones included, are pinned on the timeline with how much is covered.
- **Back to now.** A Now button springs in as soon as you leave the present.

### Full screen and slideshow

- **Full screen for big screens,** in an Ambient or Studio style, and a slideshow that moves through your locations at the pace you choose.
- **Expand to the window,** without the browser's full screen. The panel opens out into the view and shrinks back into it when you leave.
- **A 24-hour ruler.** A clock chip beside the controls unrolls into a ruler you drag to scrub the day. It coasts after a flick, and its needle holds on each eclipse peak.
- **Liquid Glass.** Choose frosted cards or glass, glass drawn by the sky or the browser, tinted clear or to the theme, with bend, frost, dispersion and zoom to tune, or a preset.
- **Switch city** from the view's own menu; the sky follows.
- **Made for a wall:** it dims at night, shifts slightly to protect the screen, and hides the controls when idle.
- **Shortcuts:** F for full screen, Shift+F for the slideshow, E to expand, Esc to leave.

### Locations and forecasts

- **My Locations.** Drag cards to reorder them. Everything refreshes every 5 minutes, with an "Updated" status that folds to a short age.
- **Hourly and 7-day forecasts.** Days 4 to 7 come from Open-Meteo, slightly faded. Tap a day to open its details.
- **Instruments.** A sun path with the sun gliding along it, a wind compass, a pressure dial, a rain gauge, a thermometer that magnifies today's range, a visibility scale, the UV index, and humidity with the dew point and a comfort label.
- **Clearer headers,** with the region and country.

### Phones

- **A sheet that grows out of its card.** Tap a city and its sheet rises from the card; close or swipe it away and it lands back where it came from. Scroll to open it to the full screen.
- **Compact cards** and a reworked header with round buttons.
- **No accidental zoom** on search, and no stray text selection while dragging cards.

### Look and feel

- **A logo.** A sun with eight flat-cut rays beside the name, and new app icons and a favicon on the night navy.
- **Frosted glass over the sky,** in light and dark themes, set in Geist Sans and Geist Mono.
- **Our own weather icons,** drawn for the app in frosted glass, with a moonlit tint at night.
- **Motion throughout.** Pages slide, cards surface and glide, menus spring open, a refresh ripples down the cards, and the readings roll in from dashes.
- **Accessible controls** from UI SDK, with keyboard and screen reader support.
- **A Settings page** for full screen, the slideshow, the glass, sky sound and Labs.
- **An About page** with the data sources, credits and this changelog.

### Under the hood

- **Faster loading.** The app moved from Create React App to Vite, and pages, the details and the sky load as they're needed.
- **Tested.** Hundreds of tests cover the app.

### Fixes

- The wind compass no longer renders tiny in Firefox.
- Full screen no longer sticks for a city where the sun is up.
- The plain sky tier no longer shows a black background.
- The 7-day forecast holds up when Open-Meteo is busy.
- Changing city in full screen now changes the sky.

## 1.0.0 — March 2024

The first Weather Report.

- **Search** for any place, with suggestions as you type.
- **Saved cities** on the home page, each opening its current conditions in a sheet.
- **Current conditions** in a grid: temperature, wind, humidity and more.
- **Themes and settings,** with custom fonts.
