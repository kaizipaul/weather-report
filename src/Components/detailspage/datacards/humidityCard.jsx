import React from 'react';
import PropTypes from 'prop-types';
import {
  Meter, MeterIndicator, MeterTrack,
} from '@ui-sdk/react/meter';
import { Droplets } from 'lucide-react';
import StatCard from './genericCard';
import { comfortOf, dewPointOf } from './dewPoint';
import './instruments.css';

const HumidityCard = ({ humidity, temperature, dewPoint = null }) => {
  const exact = dewPoint ?? dewPointOf(temperature, humidity);
  const comfort = comfortOf(exact);
  return (
    <StatCard
      icon={Droplets}
      title="Humidity"
      className="humidity-card"
      value={`${humidity}%`}
      sub={comfort.label}
      subTone={comfort.tone}
      note={`The dew point is ${Math.round(exact)}° right now.`}
    >
      <Meter value={humidity} className="humidity-meter" aria-label="Humidity">
        <MeterTrack className="meter-track">
          <MeterIndicator className="meter-fill" />
        </MeterTrack>
      </Meter>
    </StatCard>
  );
};

HumidityCard.propTypes = {
  humidity: PropTypes.number.isRequired,
  temperature: PropTypes.number.isRequired,
  dewPoint: PropTypes.number,
};

export default HumidityCard;
