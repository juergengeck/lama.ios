import { Tabs } from 'expo-router';
import { useTheme } from '@src/providers/app/AppTheme';
import { useTranslation } from 'react-i18next';
import { useOne } from '@src/providers/app/OneProvider';
import { View, ActivityIndicator, Platform, StatusBar, Dimensions, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from 'react-native-paper';
import { useRouter } from 'expo-router';

console.log('=== LOADING TABS LAYOUT ===');

// Get status bar height based on device model
const getStatusBarHeight = () => {
  if (Platform.OS !== 'ios') {
    return StatusBar.currentHeight || 0;
  }
  
  const { height: screenHeight } = Dimensions.get('window');
  
  // iPhone models with notch or Dynamic Island
  if (screenHeight === 852 || screenHeight === 844) {   // iPhone 14, iPhone 13, iPhone 12
    return 47;
  } else if (screenHeight === 926 || screenHeight === 896) {  // iPhone 14 Plus, iPhone 13 Pro Max
    return 47;
  } else if (screenHeight === 932 || screenHeight === 812) {  // iPhone 14 Pro Max, iPhone X/XS
    return 54;
  } else if (screenHeight === 780) {  // iPhone 12 Mini
    return 50;
  } else if (Platform.isPad) {  // iPads
    return 24;
  }
  
  return 20; // Classic iPhones with home button
};

const STATUS_BAR_HEIGHT = getStatusBarHeight();

// Get bottom tab bar height based on platform
const TAB_BAR_HEIGHT = Platform.select({
  ios: 49 + (Platform.OS === 'ios' && !Platform.isPad ? 34 : 0), // Add bottom spacing for notched iPhones
  default: 49,
});

export default function TabsLayout() {
  const { theme } = useTheme();
  const { t } = useTranslation('navigation');
  const { authenticator, isInitializing } = useOne();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  // Show loading while initializing
  if (isInitializing) {
    return (
      <View style={{ 
        flex: 1, 
        backgroundColor: theme.colors.background,
        justifyContent: 'center',
        alignItems: 'center',
      }}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  // Wait for authenticator
  if (!authenticator) {
    return (
      <View style={{ 
        flex: 1, 
        backgroundColor: theme.colors.background,
      }} />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <View style={styles.headerContent}>
          <View style={styles.headerSpacer} />
          <IconButton
            icon="cog"
            size={24}
            onPress={() => router.push('/(screens)/settings')}
            style={styles.headerButton}
          />
        </View>
      </View>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: {
            backgroundColor: theme.colors.background,
            borderTopColor: theme.colors.outline,
            borderTopWidth: 0.5,
            height: 49 + insets.bottom,
            paddingBottom: insets.bottom,
          },
          tabBarActiveTintColor: theme.colors.primary,
          tabBarInactiveTintColor: theme.colors.onBackground,
          tabBarBackground: () => (
            <View style={{ 
              flex: 1, 
              backgroundColor: theme.colors.background 
            }} />
          ),
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: t('tabs.home'),
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name="home" size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="messages"
          options={{
            title: t('tabs.messages'),
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name="message" size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="journal"
          options={{
            title: t('tabs.journal'),
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name="book-open-variant" size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="contacts"
          options={{
            title: t('tabs.contacts'),
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name="account-group" size={size} color={color} />
            ),
          }}
        />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    width: '100%',
  },
  headerContent: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  headerButton: {
    margin: 0,
  },
  headerSpacer: {
    flex: 1,
  }
}); 