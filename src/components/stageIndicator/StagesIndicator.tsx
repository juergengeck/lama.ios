import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';

interface StageIndicatorProps {
  stage: number;
  max: number;
}

export default function StageIndicator({ stage, max }: StageIndicatorProps) {
  return (
    <View style={styles.container}>
      <View style={styles.dots}>
        {Array.from({ length: max }, (_, i) => (
          <View
            key={i}
            style={[
              styles.dot,
              i < stage && styles.dotCompleted,
              i === stage - 1 && styles.dotCurrent,
            ]}
          />
        ))}
      </View>
      <Text style={styles.text}>
        {stage} / {max}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
  },
  dots: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#e0e0e0',
  },
  dotCompleted: {
    backgroundColor: '#1976d2',
  },
  dotCurrent: {
    backgroundColor: '#1976d2',
    transform: [{ scale: 1.5 }],
  },
  text: {
    fontSize: 12,
    color: '#666',
  },
}); 