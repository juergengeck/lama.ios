import { useInstance } from '@src/providers/app';
import { useEffect, useState } from 'react';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';

interface Profile {
  model: ProfileModel;
  personId: SHA256IdHash<Person>;
  name: string;
  email?: string;
  avatar?: string;
  isOnline: boolean;
  lastSeen?: Date;
}

export function useProfiles() {
  const { instance } = useInstance();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!instance?.leuteModel || !instance?.journalModel) return;

    const loadProfiles = async () => {
      try {
        setIsLoading(true);
        setError(null);

        // Get my profile
        const me = await instance.leuteModel.me();
        const myProfile = await me.mainProfile();
        const myName = await me.getMainProfileDisplayName() || 'Unnamed';
        const myEmail = await instance.propertyTree.getValue('profile.email') || undefined;
        
        // Set my status to online
        await myProfile.setStatus('online', 'app');
        await myProfile.saveAndLoad();

        // Only post status update if journal model is ready
        if (instance.journalModel['state'] === 'ready') {
          const statusEntry = {
            $type$: 'JournalEntry',
            $version$: 1,
            type: 'status.change',
            timestamp: Date.now(),
            data: {
              personId: myProfile.personId,
              status: 'online',
              location: 'app'
            }
          };
          const statusId = await calculateIdHashOfObj(statusEntry);
          await instance.channelManager.postToChannel('journal', {
            ...statusEntry,
            id: statusId
          });
        }

        // Get others' profiles
        const others = await instance.leuteModel.others();
        const otherProfiles = await Promise.all(
          others.map(async (someone) => {
            const profile = await someone.mainProfile();
            const name = await someone.getMainProfileDisplayName() || 'Unnamed';
            const status = profile.getStatus();
            const isOnline = status?.value === 'online';
            const lastSeen = status ? new Date(status.timestamp) : undefined;
            
            return {
              model: profile,
              personId: profile.personId,
              name,
              isOnline,
              lastSeen
            };
          })
        );

        // Combine my profile with others
        setProfiles([
          {
            model: myProfile,
            personId: myProfile.personId,
            name: myName,
            email: myEmail,
            isOnline: true,
            lastSeen: new Date()
          },
          ...otherProfiles
        ]);
      } catch (err) {
        console.error('Failed to load profiles:', err);
        setError(err instanceof Error ? err : new Error('Failed to load profiles'));
      } finally {
        setIsLoading(false);
      }
    };

    // Check if journal model is already ready
    if (instance.journalModel['state'] === 'ready') {
      loadProfiles();
    } else {
      // Wait for journal model to be ready
      const unsubscribeJournal = instance.journalModel.onStateChange.listen((state) => {
        if (state === 'ready') {
          loadProfiles();
          unsubscribeJournal();
        }
      });
    }

    // Subscribe to profile updates
    const unsubscribeLeute = instance.leuteModel.onUpdated(() => {
      // Only reload if journal model is ready
      if (instance.journalModel['state'] === 'ready') {
        loadProfiles();
      }
    });

    // Set status to offline when unmounting
    return () => {
      unsubscribeLeute();
      if (instance?.leuteModel && instance.journalModel['state'] === 'ready') {
        instance.leuteModel.me().then(async me => {
          const myProfile = await me.mainProfile();
          await myProfile.setStatus('offline', 'app');
          await myProfile.saveAndLoad();

          // Post offline status
          const offlineEntry = {
            $type$: 'JournalEntry',
            type: 'status.change',
            timestamp: Date.now(),
            data: {
              personId: myProfile.personId,
              status: 'offline',
              location: 'app'
            }
          };
          const offlineId = await calculateIdHashOfObj(offlineEntry);
          await instance.channelManager.postToChannel('journal', {
            ...offlineEntry,
            id: offlineId
          });
        }).catch(console.error);
      }
    };
  }, [instance]);

  return { profiles, isLoading, error };
}