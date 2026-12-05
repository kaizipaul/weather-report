import React from 'react';
import PropTypes from 'prop-types';
import { Radio, RadioGroup } from '@ui-sdk/react/radio';
import {
  SegmentedControl, SegmentedControlIndicator, SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import { Switch, SwitchThumb } from '@ui-sdk/react/switch';
import settings, { useFlag, useSetting } from '../../lib/settings';
import useMediaQuery, { DESKTOP } from '../../hooks/useMediaQuery';
import './settings.css';

const STYLES = [
  {
    value: 'ambient',
    name: 'A · Ambient',
    detail: 'The sky is the hero; the essentials sit in a corner.',
  },
  {
    value: 'studio',
    name: 'B · Studio',
    detail: 'Every detail on glass panels, for a wall display.',
  },
];

const RATES = [
  { value: '30', label: '30 s' },
  { value: '60', label: '1 min' },
  { value: '300', label: '5 min' },
];

// A small drawing of each full screen style, so the choice reads at a glance.
const StylePreview = ({ style }) => (
  <span className={`style-preview is-${style}`} aria-hidden="true">
    {style === 'ambient' ? (
      <>
        <span className="sp-temp">27°</span>
        <span className="sp-card" />
      </>
    ) : (
      <>
        <span className="sp-hero">8°</span>
        <span className="sp-tiles">{[0, 1, 2, 3].map((n) => <i key={n} />)}</span>
        <span className="sp-band" />
      </>
    )}
  </span>
);

StylePreview.propTypes = { style: PropTypes.oneOf(['ambient', 'studio']).isRequired };

// One on/off setting: a title, a line of explanation, and a switch.
// The whole row is the label, so a click anywhere on it flips the switch.
const Toggle = ({ preference, title, detail }) => {
  const on = useFlag(preference);
  return (
    <li>
      {/* the switch is a button inside the label, which names it */}
      {/* eslint-disable-next-line jsx-a11y/label-has-associated-control */}
      <label className="setting-row">
        <span className="setting-text">
          <span className="setting-title">{title}</span>
          <span className="setting-detail">{detail}</span>
        </span>
        <Switch
          className="switch"
          checked={on}
          onCheckedChange={(next) => preference.set(next ? 'on' : 'off')}
        >
          <SwitchThumb className="switch-thumb" />
        </Switch>
      </label>
    </li>
  );
};

Toggle.propTypes = {
  preference: PropTypes.shape({ set: PropTypes.func.isRequired }).isRequired,
  title: PropTypes.string.isRequired,
  detail: PropTypes.string.isRequired,
};

const Group = ({ id, title, children }) => (
  <section className="settings-group" aria-labelledby={id}>
    <h2 id={id} className="eyebrow settings-group-title">{title}</h2>
    {children}
  </section>
);

Group.propTypes = {
  id: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
};

const Labs = () => (
  <Group id="settings-labs" title="Labs">
    <ul className="card settings-list">
      <Toggle
        preference={settings.skyLab}
        title="Sky lab"
        detail="Adds Sky lab to the menu: tools for trying out the sky scene."
      />
    </ul>
  </Group>
);

const Settings = () => {
  const isDesktop = useMediaQuery(DESKTOP);
  const style = useSetting(settings.fullscreenStyle);
  const rate = useSetting(settings.slideshowEvery);

  return (
    <section className="settings-page">
      <h1 className="page-title">Settings</h1>

      {isDesktop && (
        <>
          <Group id="settings-fullscreen" title="Full screen">
            <p className="settings-lede">How a city looks when you open it full screen from its details.</p>
            <RadioGroup
              className="style-choices"
              aria-labelledby="settings-fullscreen"
              value={style}
              onValueChange={(next) => settings.fullscreenStyle.set(next)}
            >
              {STYLES.map((s) => (
                // the radio is a button inside the label, which names it
                // eslint-disable-next-line jsx-a11y/label-has-associated-control
                <label key={s.value} className="style-choice">
                  <Radio className="style-radio" value={s.value} />
                  <StylePreview style={s.value} />
                  <span className="setting-title">{s.name}</span>
                  <span className="setting-detail">{s.detail}</span>
                </label>
              ))}
            </RadioGroup>
          </Group>

          <Group id="settings-slideshow" title="Slideshow">
            <div className="card settings-list">
              <div className="setting-row">
                <span className="setting-text">
                  <span className="setting-title" id="slideshow-rate">Next city every</span>
                  <span className="setting-detail">Opens from the ⋯ menu beside My Locations.</span>
                </span>
                <SegmentedControl
                  aria-labelledby="slideshow-rate"
                  className="rate-control"
                  value={rate}
                  onValueChange={(next) => { if (next) settings.slideshowEvery.set(next); }}
                >
                  <SegmentedControlIndicator className="rate-indicator" />
                  {RATES.map((r) => (
                    <SegmentedControlItem key={r.value} value={r.value}>
                      {r.label}
                    </SegmentedControlItem>
                  ))}
                </SegmentedControl>
              </div>
            </div>
          </Group>

          <Group id="settings-screens" title="Big screens · full screen and slideshow">
            <ul className="card settings-list">
              <Toggle
                preference={settings.dimAtNight}
                title="Dim after sunset"
                detail="Lowers the brightness once it’s night in that city."
              />
              <Toggle
                preference={settings.protectScreen}
                title="Protect the screen"
                detail="Shifts the text a few pixels now and then, so nothing burns in."
              />
              <Toggle
                preference={settings.hideIdle}
                title="Hide controls when idle"
                detail="Buttons fade out until the mouse moves."
              />
              <Toggle
                preference={settings.bendSky}
                title="Bend the sky"
                detail="The glass bends the sky behind it. Turn it off on a slow computer: the glass stays frosted."
              />
            </ul>
          </Group>
        </>
      )}

      <Labs />

      {!isDesktop && (
        <p className="muted settings-note">Full screen and the slideshow are on the desktop app.</p>
      )}
    </section>
  );
};

export default Settings;
