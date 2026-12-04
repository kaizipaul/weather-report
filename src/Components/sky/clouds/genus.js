// The kind of cloud in the sky: the ten genera of the WMO cloud atlas, by
// height. Low (below 2 km): cumulus, stratocumulus, stratus; through every
// height: cumulonimbus, nimbostratus; mid (2–7 km): altocumulus,
// altostratus; high (above 6 km): cirrus, cirrocumulus, cirrostratus.
//
// The sky draws them with six controls on top of the look (skyParams.js):
//   flat   lays the low clouds out: 0 heaped (cumulus), ~0.6 rolls
//          (stratocumulus), 1 a sheet (stratus)
//   ci cc cs   how much cirrus, cirrocumulus, cirrostratus (8.5 km)
//   ac as      how much altocumulus, altostratus (4.5 km)
// Cumulonimbus is the storm itself (storm 1: towers and an anvil) and
// nimbostratus a low, dark, flat rain deck.

export const GENUS_KEYS = ['flat', 'ci', 'cc', 'cs', 'ac', 'as'];

const NONE = {
  flat: 0, ci: 0, cc: 0, cs: 0, ac: 0, as: 0,
};

// each genus on its own, for the lab and ?clouds=: the look's cover, dark
// and storm with it
export const GENERA = {
  cu: { label: 'Cumulus', look: { cover: 0.5, dark: 0.03, storm: 0 } },
  sc: { label: 'Stratocumulus', look: { cover: 0.85, dark: 0.25, storm: 0 }, set: { flat: 0.6 } },
  st: { label: 'Stratus', look: { cover: 1, dark: 0.35, storm: 0 }, set: { flat: 1 } },
  ns: { label: 'Nimbostratus', look: { cover: 1, dark: 0.8, storm: 0 }, set: { flat: 0.85 } },
  cb: { label: 'Cumulonimbus', look: { cover: 0.75, dark: 0.6, storm: 1 } },
  ac: { label: 'Altocumulus', look: { cover: 0, dark: 0, storm: 0 }, set: { ac: 1 } },
  as: { label: 'Altostratus', look: { cover: 0, dark: 0, storm: 0 }, set: { as: 1 } },
  ci: { label: 'Cirrus', look: { cover: 0, dark: 0, storm: 0 }, set: { ci: 1 } },
  cc: { label: 'Cirrocumulus', look: { cover: 0, dark: 0, storm: 0 }, set: { cc: 1 } },
  cs: { label: 'Cirrostratus', look: { cover: 0, dark: 0, storm: 0 }, set: { cs: 1 } },
};

export const genusLook = (id) => {
  const g = GENERA[id];
  return g ? { ...g.look, ...NONE, ...g.set } : null;
};

const RAIN_LIGHT = [1150, 1153, 1168, 1171, 1180, 1183, 1240];
const FRONT = [1063, 1066, 1069, 1072];
const MIST = [1030, 1135, 1147];
const STORM = [1087, 1273, 1276, 1279, 1282];
const WET = [1186, 1189, 1192, 1195, 1198, 1201, 1204, 1207, 1210, 1213, 1216, 1219,
  1222, 1225, 1237, 1243, 1246, 1249, 1252, 1255, 1258, 1261, 1264, 1114, 1117];

// Which clouds a weather brings, and when: the moments each genus is seen.
// hour: the local time (0–24), or undefined.
export const genusFor = (code, hour) => {
  const h = Number.isFinite(hour) ? hour : 13;
  const morning = h < 11;
  const evening = h >= 16.5;
  switch (true) {
    // a clear day: a few mares' tails high up, which the low sun lights
    // gold and pink at either end of the day
    case code === 1000:
      return { ...NONE, ci: 0.45 };
    // partly cloudy: a morning's altocumulus ("a mackerel sky"), giving way
    // to the afternoon's cumulus as the ground warms; cirrus above them by
    // evening, to catch the sunset
    case code === 1003:
      if (morning) return { ...NONE, ac: 0.75, cc: 0.35 };
      return { ...NONE, ci: evening ? 0.6 : 0.2 };
    // cloudy: a stratocumulus deck, gaps showing altocumulus above
    case code === 1006:
      return { ...NONE, flat: 0.6, ac: 0.5 };
    // overcast: a morning's low stratus, otherwise a grey altostratus
    // above a broken lower deck
    case code === 1009:
      return morning ? { ...NONE, flat: 1 } : { ...NONE, flat: 0.55, as: 1 };
    case MIST.includes(code):
      return { ...NONE, flat: 1 };
    // rain on the way (a warm front): a cirrostratus veil, the halo round
    // the sun, thickening into altostratus
    case FRONT.includes(code):
      return {
        ...NONE, flat: 0.4, cs: 0.8, as: 0.55,
      };
    // drizzle falls from stratus
    case RAIN_LIGHT.includes(code):
      return { ...NONE, flat: 0.95 };
    // steady rain or snow: nimbostratus
    case WET.includes(code):
      return { ...NONE, flat: 0.85, as: 0.6 };
    // a storm: cumulonimbus, the cirrus its anvil spreads ahead of it
    case STORM.includes(code):
      return { ...NONE, ci: 0.4 };
    default:
      return { ...NONE };
  }
};
