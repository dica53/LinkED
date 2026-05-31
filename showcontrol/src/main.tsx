import { createRoot } from 'react-dom/client';
import App from './App';
import { errorLog, infoLog } from './lib/debugLog';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element "#root" was not found');
}

// Note: StrictMode disabled due to PixiJS double-mount issues
createRoot(rootElement).render(<App />);

if (window.electronAPI) {
  void window.electronAPI.getDebugLogInfo()
    .then((info) => {
      infoLog('renderer:startup', 'Renderer booted', info);
    })
    .catch((error) => {
      errorLog('renderer:startup', 'Failed to fetch debug log info', error);
    });
}
