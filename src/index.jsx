import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Provider } from 'react-redux';
import { Preferences } from '@ui-sdk/react/preferences';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@ui-sdk/core/web.css';
import './App.css';
import store from './Redux/configureStore';
import colorScheme from './lib/colorScheme';
import settings from './lib/settings';
import App from './App';

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <BrowserRouter>
      <Provider store={store}>
        <Preferences preferences={[colorScheme, ...Object.values(settings)]}>
          <App />
        </Preferences>
      </Provider>
    </BrowserRouter>
  </React.StrictMode>,
);
