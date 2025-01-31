import { useTranslate } from 'one.core';
import { ChevronLeft } from '@mui/icons-material';
import { BackButton } from 'one.core';
import { Box, Typography, useTheme } from '@mui/material';

/**
 * Layout component for the settings screen
 * Provides consistent header with back navigation and title
 */
function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslate();  // Remove 'leute' namespace - we'll handle it in i18n setup
  const theme = useTheme();

  return (
    <Box>
      {/* Header section */}
      <Box sx={{ 
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        p: 3,
        borderBottom: `1px solid ${theme.palette.divider}`
      }}>
        <BackButton
          icon={<ChevronLeft />}  // The BackButton component handles theming
          to="/"
          aria-label={t('common.back')}
        />
        <Typography variant="h5" component="h1">
          {t('settings.title')}
        </Typography>
      </Box>

      {/* Rest of layout */}
      {children}
    </Box>
  );
}

export default SettingsLayout; 