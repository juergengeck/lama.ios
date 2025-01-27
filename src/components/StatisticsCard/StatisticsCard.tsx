import React from 'react';
import { MaterialIcons } from '@expo/vector-icons';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

interface StatisticsCardProps {
  onDetailsClick: () => void;
  activityLevel?: string;
  cancerRisk?: string;
}

export const StatisticsCard: React.FC<StatisticsCardProps> = ({ 
  onDetailsClick,
  activityLevel,
  cancerRisk
}) => {
  return (
    <View style={styles.section}>
      <Text style={styles.title}>Statistik</Text>
      <View style={styles.card}>
        <View style={styles.header}>
          <MaterialIcons name="person" size={24} color="#000" />
        </View>
        <View style={styles.content}>
          <View style={styles.statisticItem}>
            <Text style={styles.label}>Ihr Aktivitätslevel:</Text>
            <Text style={styles.value}>{activityLevel}</Text>
          </View>
          <View style={styles.statisticItem}>
            <Text style={styles.label}>Krebsrisiko:</Text>
            <Text style={styles.value}>{cancerRisk}</Text>
          </View>
          <TouchableOpacity style={styles.button} onPress={onDetailsClick}>
            <Text style={styles.buttonText}>Ausführliche Ergebnisse</Text>
            <MaterialIcons name="chevron-right" size={24} color="#000" />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  section: {
    padding: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  content: {
    flex: 1,
  },
  statisticItem: {
    marginBottom: 12,
  },
  label: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  value: {
    fontSize: 16,
    fontWeight: '500',
    color: '#000',
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 8,
    marginTop: 16,
    backgroundColor: '#f5f5f5',
    borderRadius: 4,
  },
  buttonText: {
    fontSize: 16,
    color: '#000',
  },
});

export default StatisticsCard;