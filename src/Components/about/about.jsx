import React from 'react';
import PropTypes from 'prop-types';
import {
  ChevronDown, CodeXml, Database, ExternalLink, History, Layers, RefreshCw, ShieldCheck,
} from 'lucide-react';
import {
  Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger,
} from '@ui-sdk/react/accordion';
import { version } from '../../../package.json';
import changelog from './changelog';
import BrandSun from '../brand/brandSun';
import './about.css';

// One line in a grouped list: a title, a short explanation, and an
// optional link out (opens in a new tab).
const Row = ({
  title, detail, href = null, meta = null,
}) => {
  const body = (
    <>
      <span className="about-row-text">
        <span className="about-row-title">{title}</span>
        <span className="about-row-detail">{detail}</span>
      </span>
      {meta && <span className="about-row-meta">{meta}</span>}
      {href && <ExternalLink aria-hidden="true" className="about-row-out" />}
    </>
  );
  return (
    <li>
      {href ? (
        <a className="about-row is-link" href={href} target="_blank" rel="noreferrer">
          {body}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : <div className="about-row">{body}</div>}
    </li>
  );
};

Row.propTypes = {
  title: PropTypes.string.isRequired,
  detail: PropTypes.string.isRequired,
  href: PropTypes.string,
  meta: PropTypes.string,
};

const Group = ({ icon: Icon, title, children }) => (
  <section className="about-group" aria-label={title}>
    <h2 className="eyebrow about-group-title">
      <Icon aria-hidden="true" />
      {title}
    </h2>
    <ul className="card about-list">{children}</ul>
  </section>
);

Group.propTypes = {
  icon: PropTypes.elementType.isRequired,
  title: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
};

// Each release from CHANGELOG.md, its areas folding open one by one
const Changelog = () => (
  <section className="about-group" aria-labelledby="changelog-title">
    <h2 id="changelog-title" className="eyebrow about-group-title">
      <History aria-hidden="true" />
      Changelog
    </h2>
    {changelog.map((release) => (
      <article
        key={release.version}
        className="card about-release"
        aria-labelledby={`release-${release.version}`}
      >
        <header className="about-release-head">
          <h3 id={`release-${release.version}`} className="about-release-version">
            {`Version ${release.version}`}
          </h3>
          <span className="about-release-date">{release.date}</span>
        </header>
        {release.summary && <p className="about-release-summary">{release.summary}</p>}
        <Accordion multiple className="about-release-areas">
          {release.sections.map((section) => (
            <AccordionItem key={section.title} value={section.title} className="about-area">
              {/* (the accordion puts its trigger inside this heading) */}
              {/* eslint-disable-next-line jsx-a11y/heading-has-content */}
              <AccordionHeader render={<h4 />} className="about-area-head">
                <AccordionTrigger className="about-area-trigger">
                  <span>{section.title}</span>
                  <span className="about-area-count">{section.items.length}</span>
                  <ChevronDown aria-hidden="true" className="about-area-chevron" />
                </AccordionTrigger>
              </AccordionHeader>
              <AccordionPanel className="about-area-panel">
                <ul className="about-area-list">
                  {section.items.map((item) => (
                    <li key={`${item.lead}${item.text}`}>
                      {item.lead && <strong>{item.lead}</strong>}
                      {item.lead && item.text ? ' ' : ''}
                      {item.text}
                    </li>
                  ))}
                </ul>
              </AccordionPanel>
            </AccordionItem>
          ))}
        </Accordion>
      </article>
    ))}
  </section>
);

const About = () => (
  <section className="about-page">
    <h1 className="page-title">About</h1>

    <div className="card about-hero">
      <BrandSun className="about-sun" />
      <div>
        <p className="about-name">
          Weather Report
          <span className="about-version">{`v${version}`}</span>
        </p>
        <p className="muted about-lede">
          Current conditions, the next 24 hours and a week ahead for the places
          you care about, read like a set of instruments.
        </p>
      </div>
    </div>

    <Changelog />

    <Group icon={Database} title="Data sources">
      <Row
        title="WeatherAPI.com"
        detail="Current conditions, hourly and 3-day forecasts, sunrise and sunset, and place search."
        href="https://www.weatherapi.com/"
        meta="Primary"
      />
      <Row
        title="Open-Meteo"
        detail="Days 4–7 of the forecast, shown slightly faded. Data under CC BY 4.0."
        href="https://open-meteo.com/"
        meta="Extended"
      />
    </Group>

    <Group icon={RefreshCw} title="How it works">
      <Row title="Refreshes every 5 minutes" detail="Saved locations and the open forecast update on their own while the tab is open." />
      <Row title="Comfort from the dew point" detail="Humidity labels (dry to miserable) follow the dew point, which tracks how muggy the air feels better than relative humidity." />
      <Row title="Instruments" detail="The thermometer magnifies today’s range; the rain gauge, pressure dial and compass read like the real tools." />
    </Group>

    <Group icon={ShieldCheck} title="Privacy">
      <Row title="Nothing leaves your browser" detail="Your saved locations, their order and recent searches are kept in this browser only. There’s no account and no tracking." />
    </Group>

    <Group icon={Layers} title="Built with">
      <Row title="React and Redux Toolkit" detail="Interface and app state." />
      <Row title="UI SDK" detail="Accessible components: menus, sheets, meters and scroll areas." href="https://www.npmjs.com/package/@ui-sdk/react" />
      <Row title="Lucide" detail="Icons." href="https://lucide.dev/" />
      <Row title="Geist Sans and Geist Mono" detail="Typefaces by Vercel." href="https://vercel.com/font" />
    </Group>

    <Group icon={CodeXml} title="Credits">
      <Row title="Made by Paul Kaizirege" detail={`© ${new Date().getFullYear()}`} />
      <Row title="Source code" detail="kaizipaul/weather-report on GitHub." href="https://github.com/kaizipaul/weather-report" />
    </Group>
  </section>
);

export default About;
