import React, { useEffect } from 'react';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { ColorSchemeName } from 'react-native';
import { AppModel } from '../models/AppModel';

// Import screens here
// Example: import HomeScreen from '../screens/HomeScreen';

// Define your navigation types
type RootStackParamList = {
  Root: undefined;
  // Add more screens as needed
};

// Create navigators
const Stack = createStackNavigator<RootStackParamList>();
const BottomTab = createBottomTabNavigator();

// Bottom tab navigator
function BottomTabNavigator({ appModel }: { appModel: AppModel }) {
  return (
    <BottomTab.Navigator initialRouteName="Home">
      {/* Add your tab screens here */}
      <BottomTab.Screen 
        name="Home"
        component={({ navigation }) => (
          <div>Home placeholder - replace with your component</div>
        )} 
      />
    </BottomTab.Navigator>
  );
}

// Root stack navigator
export default function Navigation({ colorScheme, appModel }: { colorScheme: ColorSchemeName, appModel: AppModel }) {
  return (
    <NavigationContainer
      theme={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Stack.Navigator>
        <Stack.Screen 
          name="Root" 
          options={{ headerShown: false }}
        >
          {(props) => <BottomTabNavigator {...props} appModel={appModel} />}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
} 