import React from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import { SvgXml } from 'react-native-svg';

// Adjusted SVG to include proper viewBox and removed transform
const lamaLogo = `<svg viewBox="0 0 610 1242" width="610" height="1242" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xml:space="preserve"><g><rect x="194.5" y="135.5" width="38.0002" height="84.9999" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="#EEEEEE" fill-opacity="1"/><path d="M61.5 258.486C61.5 224.252 89.252 196.5 123.486 196.5L303.514 196.5C337.748 196.5 365.5 224.252 365.5 258.486L365.5 258.514C365.5 292.748 337.748 320.5 303.514 320.5L123.486 320.5C89.252 320.5 61.5 292.748 61.5 258.514Z" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="#EEEEEE" fill-rule="evenodd" fill-opacity="1"/><path d="M72.117 292.5C52.925 339.931 88.849 392.481 82.809 442.225 75.854 499.517 21.983 548.052 13.31 605.18 -4.952 725.5 45.954 846.24 66.771 966.28 79.545 1039.96 58.807 1143.78 136.27 1182.07 229.062 1227.93 232.5 1015.79 232.5 926.65" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="none" fill-rule="evenodd"/><path d="M179.5 895.5C207.131 910.7 242.283 917.5 275.5 917.5" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="none" fill-rule="evenodd"/><path d="M489.5 851.5C343.784 851.5 377.558 1074.91 302.589 1178.2 288.38 1197.79 242.034 1176.69 222.5 1160.54" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="none" fill-rule="evenodd"/><path d="M382.019 320.5C341.894 413.605 333.051 532.799 403.432 614.46 444.615 662.25 565.022 658.6 585.424 713.82 626.402 824.76 592.483 952.03 531.892 1057.46 510.574 1094.56 524.044 1147.41 483.73 1173.38 472.423 1180.68 447.489 1175.28 440.904 1165.1 394.368 1093.13 441.694 1001.32 408.785 924.97" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="none" fill-rule="evenodd"/><path d="M435.5 1156.04C435.5 1184.42 491.441 1218.87 521.149 1204.27 544.303 1192.89 529.536 1154.15 510.457 1138.5" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="none" fill-rule="evenodd"/><path d="M110.198 1164.5C110.198 1183.68 88.455 1208.32 104.861 1221.89 130.761 1243.31 226.834 1199.16 200.934 1177.74" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="none" fill-rule="evenodd"/><path d="M227.294 1173.5C216.046 1192.08 214.614 1227.5 237.96 1235.22 265.426 1244.32 306.862 1190.8 285.94 1173.5" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="none" fill-rule="evenodd"/><path d="M80.5 226.5C80.5 192.047 103.445 149.303 142.362 136.506 214.307 112.849 332 150.414 356.5 210.849" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="none" fill-rule="evenodd"/><path d="M94.642 195.5C25.588 195.5 5.197 44.368 70.713 26.421 124.194 11.769 124.668 108.306 142.5 152.247" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="none" fill-rule="evenodd"/><path d="M290.5 128.653C321.949 92.335 312.15 -10.002 360.805 6.85 421.062 27.723 406.694 135.749 360.805 175.5" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="none" fill-rule="evenodd"/><path d="M156.5 340.491C181.88 340.491 232.5 357.828 232.5 336.5" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="none" fill-rule="evenodd"/><path d="M199.467 328.5C195.547 338.929 199.721 352.724 208.5 360.5" stroke="#595959" stroke-width="6.875" stroke-linecap="butt" stroke-linejoin="round" stroke-miterlimit="10" stroke-opacity="1" fill="none" fill-rule="evenodd"/></g></svg>`;

interface AuthLogoProps {
  size?: number;
  fillHeight?: boolean;
}

/**
 * AuthLogo Component
 * 
 * Displays the LAMA logo on authentication screens.
 * The logo is rendered using react-native-svg and maintains aspect ratio.
 * The SVG viewBox is adjusted to show the complete lama.
 * 
 * @param {number} size - The desired width of the logo (default: calculated from screen width)
 * @param {boolean} fillHeight - If true, the logo will fill the available height
 */
export function AuthLogo({ size, fillHeight = false }: AuthLogoProps) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const defaultSize = Math.min(screenWidth * 0.77, 308); // 77% of screen width (10% larger), max 308 (280 * 1.1)
  const aspectRatio = 1242 / 610;

  let logoWidth = size || defaultSize;
  let logoHeight = logoWidth * aspectRatio;

  if (fillHeight) {
    // Calculate size based on available height (assuming ~44% of screen height - 10% more than before)
    const availableHeight = screenHeight * 0.44;
    logoHeight = availableHeight;
    logoWidth = logoHeight / aspectRatio;
  }

  return (
    <View style={styles.container}>
      <SvgXml xml={lamaLogo} width={logoWidth} height={logoHeight} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    marginBottom: 24,
  },
}); 
