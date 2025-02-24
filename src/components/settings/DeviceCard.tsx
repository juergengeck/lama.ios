/**
 * DeviceCard Component
 * 
 * Displays and manages IoM device requests:
 * - Shows request details
 * - Handles request affirmation
 * - Shows connection status
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Surface, Text, Button, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import type { IoMRequest } from '@refinio/one.models/lib/recipes/IoM/IoMRequest.js';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';

interface DeviceCardProps {
  requestHash: SHA256Hash<IoMRequest>;
  request: IoMRequest;
  onAffirm: () => void;
}

export function DeviceCard({ requestHash, request, onAffirm }: DeviceCardProps) {
  const { t } = useTranslation('device');
  const theme = useTheme();

  return (
    <Surface style={[styles.container, { backgroundColor: theme.colors.surface }]}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text variant="titleMedium">
            {t('iom.request.title')}
          </Text>
        </View>
        
        <View style={styles.statusRow}>
          <Text variant="bodySmall">
            {t('iom.request.initiator')}
          </Text>
          <Text>{request.initiator}</Text>
        </View>
      </View>

      {/* Details */}
      <View style={styles.details}>
        <View style={styles.detailRow}>
          <Text variant="bodySmall">{t('iom.request.mainId')}</Text>
          <Text>{request.mainId}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text variant="bodySmall">{t('iom.request.alternateId')}</Text>
          <Text>{request.alternateId}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text variant="bodySmall">{t('iom.request.mode')}</Text>
          <Text>{request.mode}</Text>
        </View>
      </View>

      {/* Actions */}
      <View style={styles.actions}>
        <Button 
          mode="contained" 
          onPress={onAffirm}
          icon="check"
        >
          {t('iom.request.affirm')}
        </Button>
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    borderRadius: 8,
    elevation: 2,
  },
  header: {
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  details: {
    marginTop: 16,
    gap: 12,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  actions: {
    marginTop: 16,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
}); 