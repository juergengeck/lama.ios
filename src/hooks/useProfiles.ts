import { useInstance } from '@src/providers/app';
import { useEffect, useState, useCallback } from 'react';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import type { Model } from '../models/Model';
import type { Settings } from '../settings/types';
import type { JournalModel } from '../models/journal/JournalModel';

interface Profile {
  model: ProfileModel;
  personId: SHA256IdHash<Person>;
  name: string;
  isOnline: boolean;
  lastSeen?: Date;
}

export async function getMyEmail(instance: Model | undefined): Promise<string | undefined> {
  if (!instance) return undefined;
  const profile = await instance.settingsManager.getValue('profile');
  return profile?.email;
}

export function useProfiles() {
  const { instance } = useInstance();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [isInitialized, setIsInitialized] = useState(false);

  const loadProfiles = useCallback(async (showLoading = false) => {
    if (!instance?.leuteModel) return;
    
    try {
      if (showLoading) {
        setIsLoading(true);
      }
      setError(null);

      // Get my profile
      const me = await instance.leuteModel.me();
      const myProfile = await me.mainProfile();
      const myStatus = await myProfile.getStatus();

      // Get others' profiles
      const others = await instance.leuteModel.others();
      const otherProfiles = await Promise.all(
        others.map(async (someone) => {
          const profile = await someone.mainProfile();
          const status = await profile.getStatus();
          const isOnline = status?.value === 'online';
          const lastSeen = status ? new Date(status.timestamp) : undefined;
          
          return {
            model: profile,
            personId: profile.personId,
            name: status?.value || 'Unnamed',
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
          name: myStatus?.value || 'Unnamed',
          isOnline: true,
          lastSeen: new Date()
        },
        ...otherProfiles
      ]);

      if (!isInitialized) {
        setIsInitialized(true);
      }
    } catch (err) {
      console.error('Failed to load profiles:', err);
      setError(err instanceof Error ? err : new Error('Failed to load profiles'));
    } finally {
      if (showLoading) {
        setIsLoading(false);
      }
    }
  }, [instance, isInitialized]);

  useEffect(() => {
    if (!instance?.leuteModel) return;

    // Initial load with loading indicator
    loadProfiles(true);

    // Subscribe to profile updates - no loading indicator for updates
    const unsubscribeLeute = instance.leuteModel.onUpdated(() => {
      loadProfiles(false);
    });

    // Set status to offline when unmounting
    return () => {
      unsubscribeLeute();
      if (instance?.leuteModel) {
        instance.leuteModel.me()
          .then(me => me.mainProfile())
          .then(profile => profile.setStatus('offline', 'app'))
          .catch(console.error);
      }
    };
  }, [instance, loadProfiles]);

  return { profiles, isLoading, error };
}