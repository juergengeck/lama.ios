/**
 * Calendar Screen
 * 
 * Displays and manages user calendar.
 * Shows journal entries in a calendar view.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import { Text, useTheme, IconButton } from 'react-native-paper';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import { Calendar, type DateData } from 'react-native-calendars';
import type { MarkedDates } from 'react-native-calendars/src/types';
import type { JournalEntry } from '@src/models/journal/JournalModel';

export default function CalendarScreen() {
  const { instance, isAuthenticated } = useInstance();
  const { t } = useTranslation('calendar');
  const tCommon = useTranslation('common').t;
  const theme = useTheme();
  const router = useRouter();

  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [markedDates, setMarkedDates] = useState<MarkedDates>({});

  useEffect(() => {
    if (!instance?.journalModel) return;

    const handleJournalEvent = (data: { type: string; entry: JournalEntry }) => {
      setEntries(current => {
        const newEntries = [...current];
        const index = newEntries.findIndex(e => e.id === data.entry.id);
        if (index === -1) {
          newEntries.push(data.entry);
        } else {
          newEntries[index] = data.entry;
        }
        return newEntries.sort((a, b) => b.timestamp - a.timestamp);
      });
    };

    const unsubscribeUpdated = instance.journalModel.onUpdated.listen(handleJournalEvent);
    return () => unsubscribeUpdated();
  }, [instance?.journalModel]);

  useEffect(() => {
    // Update marked dates when entries change
    const marked: MarkedDates = {};
    entries.forEach(entry => {
      const date = new Date(entry.timestamp).toISOString().split('T')[0];
      marked[date] = {
        marked: true,
        dotColor: theme.colors.primary
      };
    });
    
    // Highlight selected date
    if (selectedDate) {
      marked[selectedDate] = {
        ...marked[selectedDate],
        selected: true,
        selectedColor: theme.colors.primary
      };
    }
    
    setMarkedDates(marked);
  }, [entries, selectedDate, theme.colors.primary]);

  const onDayPress = useCallback((day: DateData) => {
    setSelectedDate(day.dateString);
  }, []);

  const selectedEntries = entries.filter(entry => {
    const entryDate = new Date(entry.timestamp).toISOString().split('T')[0];
    return entryDate === selectedDate;
  });

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <Pressable 
          style={styles.backButton}
          onPress={() => router.back()}
        >
          <IconButton
            icon="chevron-left"
            size={24}
            iconColor={theme.colors.primary}
            style={styles.backIcon}
          />
          <Text style={[styles.backText, { color: theme.colors.primary }]}>
            {tCommon('back')}
          </Text>
        </Pressable>
        <Text style={[styles.title, { color: theme.colors.onBackground }]}>
          {t('title')}
        </Text>
      </View>
      <View style={styles.content}>
        <Calendar
          theme={{
            calendarBackground: theme.colors.background,
            textSectionTitleColor: theme.colors.onBackground,
            selectedDayBackgroundColor: theme.colors.primary,
            selectedDayTextColor: theme.colors.onPrimary,
            todayTextColor: theme.colors.primary,
            dayTextColor: theme.colors.onBackground,
            textDisabledColor: theme.colors.onSurfaceDisabled,
            monthTextColor: theme.colors.onBackground,
            arrowColor: theme.colors.primary,
          }}
          markedDates={markedDates}
          onDayPress={onDayPress}
          enableSwipeMonths
        />
        <View style={styles.entriesContainer}>
          {selectedEntries.length > 0 ? (
            selectedEntries.map(entry => (
              <View 
                key={entry.id} 
                style={[styles.entryCard, { backgroundColor: theme.colors.surfaceVariant }]}
              >
                <Text style={[styles.entryTime, { color: theme.colors.onSurfaceVariant }]}>
                  {new Date(entry.timestamp).toLocaleTimeString()}
                </Text>
                <Text style={[styles.entryData, { color: theme.colors.onSurfaceVariant }]}>
                  {entry.data}
                </Text>
              </View>
            ))
          ) : (
            <Text style={[styles.noEntries, { color: theme.colors.onSurfaceVariant }]}>
              {t('noEntries')}
            </Text>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 60,
    paddingHorizontal: 4,
    height: 100,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: -8,
  },
  backIcon: {
    margin: 0,
  },
  backText: {
    marginLeft: -8,
    fontSize: 17,
  },
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    marginRight: 32, // To center the title accounting for back button
  },
  content: {
    flex: 1,
  },
  entriesContainer: {
    flex: 1,
    padding: 16,
  },
  entryCard: {
    padding: 16,
    marginBottom: 8,
    borderRadius: 8,
  },
  entryTime: {
    fontSize: 12,
    marginBottom: 4,
  },
  entryData: {
    fontSize: 14,
  },
  noEntries: {
    textAlign: 'center',
    marginTop: 16,
    fontStyle: 'italic',
  },
}); 