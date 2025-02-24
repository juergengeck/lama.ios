/**
 * Device Settings Screen
 * Shows and manages both IoM (Internet of Me) and IoP (Internet of People) connections.
 * Uses one.leute's connection infrastructure for compatibility.
 */

import React, { useState, useCallback, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text, Surface, Button, Portal, useTheme } from 'react-native-paper';
import { DeviceCard } from '@src/components/settings/DeviceCard';
import { DeviceDiscoveryDialog } from '@src/components/settings/DeviceDiscoveryDialog';
import LoadingView from '@src/components/LoadingView';
import ErrorView from '@src/components/ErrorView';
import ScreenLayout from '@src/components/layout/ScreenLayout';
import type { IoMRequest } from '@refinio/one.models/lib/recipes/IoM/IoMRequest.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { ConnectionInfo } from '@refinio/one.models/lib/misc/ConnectionEstablishment/LeuteConnectionsModule.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import { useAppModel } from '@src/hooks/useAppModel';
import { useNotifications } from '@src/hooks/useNotifications';

interface IoMRequestWithHash {
  active: boolean;
  requestHash: SHA256Hash<IoMRequest>;
  request: IoMRequest;
}

interface ConnectionGroup {
  personId: SHA256IdHash<Person>;
  name: string;
  connections: ConnectionInfo[];
}

export default function DeviceSettingsScreen() {
  const { t } = useTranslation('device');
  const theme = useTheme();
  const appModel = useAppModel();
  const notifications = useNotifications();
  
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [iomConnections, setIomConnections] = useState<ConnectionGroup[]>([]);
  const [iopConnections, setIopConnections] = useState<ConnectionGroup[]>([]);
  const [iomRequests, setIomRequests] = useState<IoMRequestWithHash[]>([]);
  const [isDiscoveryDialogVisible, setDiscoveryDialogVisible] = useState(false);

  // Group connections by person and get names
  const groupConnections = useCallback(async (
    connections: ConnectionInfo[],
  ): Promise<ConnectionGroup[]> => {
    // Group by person ID
    const groups = new Map<SHA256IdHash<Person>, ConnectionInfo[]>();
    for (const conn of connections) {
      const existing = groups.get(conn.remotePersonId) || [];
      groups.set(conn.remotePersonId, [...existing, conn]);
    }

    // Create groups with names
    const result: ConnectionGroup[] = [];
    for (const [personId, conns] of groups.entries()) {
      const name = appModel.leuteModel.getPersonName(personId);
      result.push({
        personId,
        name: name || t('unnamed'),
        connections: conns
      });
    }

    return result;
  }, [appModel.leuteModel, t]);

  // Load connections and requests
  useEffect(() => {
    let mounted = true;

    const loadState = async () => {
      try {
        setIsLoading(true);
        setError(null);

        // Get all connections
        const connections = appModel.connections.connectionsInfo();
        
        // Split and group by type
        const iomConns = await groupConnections(
          connections.filter((conn: ConnectionInfo) => conn.isInternetOfMe)
        );
        const iopConns = await groupConnections(
          connections.filter((conn: ConnectionInfo) => !conn.isInternetOfMe)
        );
        
        if (mounted) {
          setIomConnections(iomConns);
          setIopConnections(iopConns);
        }

        // Get IoM requests
        const requests = await appModel.iom.requestManager.allRequests();
        if (mounted) {
          setIomRequests(requests);
        }

        setError(null);
        setIsLoading(false);

        // Subscribe to connection changes
        const connSub = appModel.connections.onConnectionsChange(async () => {
          if (!mounted) return;
          const newConnections = appModel.connections.connectionsInfo();
          setIomConnections(await groupConnections(
            newConnections.filter((conn: ConnectionInfo) => conn.isInternetOfMe)
          ));
          setIopConnections(await groupConnections(
            newConnections.filter((conn: ConnectionInfo) => !conn.isInternetOfMe)
          ));
        });

        // Subscribe to IoM request events
        const newRequestSub = appModel.iom.requestManager.onNewRequest
          .listen((requestHash: SHA256Hash<IoMRequest>, request: IoMRequest) => {
            if (mounted) {
              setIomRequests(prev => [...prev, { active: true, requestHash, request }]);
            }
          });

        const requestUpdateSub = appModel.iom.requestManager.onRequestUpdate
          .listen((requestHash: SHA256Hash<IoMRequest>, request: IoMRequest) => {
            if (mounted) {
              setIomRequests(prev => prev.map(r => 
                r.requestHash === requestHash ? { active: true, requestHash, request } : r
              ));
            }
          });

        const requestCompleteSub = appModel.iom.requestManager.onRequestComplete
          .listen((requestHash: SHA256Hash<IoMRequest>, request: IoMRequest) => {
            if (mounted) {
              setIomRequests(prev => prev.filter(r => r.requestHash !== requestHash));
            }
          });

        return () => {
          connSub();
          newRequestSub();
          requestUpdateSub();
          requestCompleteSub();
        };

      } catch (err) {
        console.error('[DeviceSettings] Failed to load state:', err);
        if (mounted) {
          setError(err instanceof Error ? err : new Error('Failed to load state'));
          setIsLoading(false);
        }
      }
    };

    loadState();
    return () => { mounted = false; };
  }, [appModel, groupConnections]);

  // Handle request affirmation
  const handleAffirmRequest = useCallback(async (requestHash: SHA256Hash<IoMRequest>) => {
    try {
      await appModel.iom.requestManager.affirmRequest(requestHash);
      notifications.success('Request approved successfully');
    } catch (err) {
      console.error(`[DeviceSettings] Error affirming request ${requestHash}:`, err);
      notifications.error('Failed to approve request. Please try again.');
    }
  }, [appModel, notifications]);

  // Handle discovery dialog
  const handleStartDiscovery = useCallback(() => {
    setDiscoveryDialogVisible(true);
  }, []);

  const handleStopDiscovery = useCallback(() => {
    setDiscoveryDialogVisible(false);
  }, []);

  if (isLoading) {
    return <LoadingView />;
  }

  if (error) {
    return <ErrorView error={error} />;
  }

  return (
    <ScreenLayout>
      <View style={styles.container}>
        {/* Add new device button */}
        <Button 
          mode="contained" 
          onPress={handleStartDiscovery}
          icon="plus"
          style={styles.addButton}
        >
          {t('devices.add')}
        </Button>

        {/* Show IoM connections */}
        {iomConnections.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              {t('devices.iomConnections')}
            </Text>
            <View style={styles.connectionList}>
              {iomConnections.map(group => (
                <Surface key={group.personId} style={styles.connectionGroup}>
                  <Text style={styles.groupTitle}>{group.name}</Text>
                  {group.connections.map(connection => (
                    <Surface key={connection.id} style={styles.connectionCard}>
                      <Text style={styles.connectionId}>{connection.id}</Text>
                      <Text style={styles.connectionStatus}>
                        {connection.isConnected ? t('status.connected') : t('status.disconnected')}
                      </Text>
                    </Surface>
                  ))}
                </Surface>
              ))}
            </View>
          </View>
        )}

        {/* Show IoP connections */}
        {iopConnections.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              {t('devices.iopConnections')}
            </Text>
            <View style={styles.connectionList}>
              {iopConnections.map(group => (
                <Surface key={group.personId} style={styles.connectionGroup}>
                  <Text style={styles.groupTitle}>{group.name}</Text>
                  {group.connections.map(connection => (
                    <Surface key={connection.id} style={styles.connectionCard}>
                      <Text style={styles.connectionId}>{connection.id}</Text>
                      <Text style={styles.connectionStatus}>
                        {connection.isConnected ? t('status.connected') : t('status.disconnected')}
                      </Text>
                    </Surface>
                  ))}
                </Surface>
              ))}
            </View>
          </View>
        )}

        {/* Show pending IoM requests */}
        {iomRequests.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              {t('devices.pendingRequests')}
            </Text>
            <View style={styles.requestList}>
              {iomRequests.map(({ requestHash, request }) => (
                <DeviceCard
                  key={requestHash}
                  requestHash={requestHash}
                  request={request}
                  onAffirm={() => handleAffirmRequest(requestHash)}
                />
              ))}
            </View>
          </View>
        )}

        {/* Discovery dialog */}
        <Portal>
          <DeviceDiscoveryDialog
            visible={isDiscoveryDialogVisible}
            onDismiss={handleStopDiscovery}
          />
        </Portal>
      </View>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  addButton: {
    marginBottom: 16,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  connectionList: {
    gap: 16,
  },
  connectionGroup: {
    padding: 16,
    borderRadius: 8,
  },
  groupTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  connectionCard: {
    padding: 12,
    marginTop: 8,
    borderRadius: 4,
  },
  connectionId: {
    fontSize: 14,
  },
  connectionStatus: {
    fontSize: 12,
    marginTop: 4,
  },
  requestList: {
    gap: 12,
  },
}); 