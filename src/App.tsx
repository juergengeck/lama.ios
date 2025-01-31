import { ThemeProvider } from '@mui/material/styles';
import { CssBaseline } from '@mui/material';
import { theme } from 'one.core';
import { I18nProvider } from 'one.core';

function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <I18nProvider
        namespaces={['leute']}
        defaultNamespace="leute"
      >
        {/* Rest of your app */}
      </I18nProvider>
    </ThemeProvider>
  );
}

export default App; 