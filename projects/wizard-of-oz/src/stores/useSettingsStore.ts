import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { logger } from '../lib/logger';
import { useAuthStore } from './useAuthStore';
import type { Database } from '../types/database';

export type UserSettings = Database['public']['Tables']['user_settings']['Row'] & {
  baby_name?: string | null;
};

async function getCurrentUser() {
  const cachedUser = useAuthStore.getState().user;
  if (cachedUser) return cachedUser;
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user ?? null;
}

interface SettingsState {
  settings: UserSettings | null;
  loading: boolean;
  fetchSettings: () => Promise<void>;
  updateSettings: (updates: Partial<Omit<UserSettings, 'user_id' | 'created_at' | 'updated_at'>>) => Promise<void>;
  updateBirthdate: (birthdate: string) => Promise<void>;
  updateBabyBirthdate: (birthdate: string) => Promise<void>;
  updateBabyProfile: (name: string | null, birthdate: string | null) => Promise<void>;
  updateReminderSettings: (settings: {
    reminder_email: string;
    reminders_enabled: boolean;
    reminder_time: string;
    timezone: string;
  }) => Promise<void>;
  generateInviteCode: () => Promise<string>;
  joinWithCode: (inviteCode: string) => Promise<void>;
  getSharedUsers: () => Promise<Array<{ user_id: string; email: string | null }>>;
  removeSharedUser: (sharedUserId: string) => Promise<void>;
  leaveSharedAlbum: (shareId: string) => Promise<void>;
  getJoinedAccount: () => Promise<{ id: string; owner_user_id: string } | null>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: null,
  loading: false,

  fetchSettings: async () => {
    set({ loading: true });
    console.log('[SettingsStore] Fetching settings...');

    try {
      const user = await getCurrentUser();
      if (!user) {
        console.error('[SettingsStore] Not authenticated');
        throw new Error('Not authenticated');
      }
      console.log('[SettingsStore] User ID:', user.id);

      const { data, error } = await supabase
        .from('user_settings')
        .select('*')
        .eq('user_id', user.id)
        .single();

      console.log('[SettingsStore] Settings query result:', { data: !!data, error: error?.message });

      if (error && error.code !== 'PGRST116') {
        // PGRST116 = no rows returned
        logger.error('Error fetching settings', { error: error.message }, 'SettingsStore');
        throw error;
      }

      if (!data) {
        // Create default settings if they don't exist
        const { data: newSettings, error: insertError } = await supabase
          .from('user_settings')
          .insert({
            user_id: user.id,
            baby_birthdate: null,
          } as never)
          .select()
          .single();

        if (insertError) {
          logger.error('Error creating settings', { error: insertError.message }, 'SettingsStore');
          throw insertError;
        }

        set({ settings: newSettings as UserSettings, loading: false });
      } else {
        set({ settings: data as UserSettings, loading: false });
      }
    } catch (error) {
      logger.error('Unexpected error fetching settings', {
        error: error instanceof Error ? error.message : String(error)
      }, 'SettingsStore');
      set({ loading: false, settings: null });
    }
  },

  updateSettings: async (updates) => {
    console.log('[SettingsStore] Updating settings:', updates);
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('Not authenticated');

      // Use upsert to handle case where settings record doesn't exist yet
      const { data, error } = await supabase
        .from('user_settings')
        .upsert({
          user_id: user.id,
          ...updates,
          updated_at: new Date().toISOString()
        } as never, {
          onConflict: 'user_id'
        })
        .select()
        .single();

      if (error) {
        console.error('[SettingsStore] Error updating settings:', error.message, error.code);
        logger.error('Error updating settings', { error: error.message }, 'SettingsStore');
        throw error;
      }

      console.log('[SettingsStore] Settings updated successfully');
      set({ settings: data as UserSettings });
      logger.info('Settings updated', { updates }, 'SettingsStore');
    } catch (error) {
      console.error('[SettingsStore] Unexpected error updating settings:', error);
      logger.error('Unexpected error updating settings', {
        error: error instanceof Error ? error.message : String(error)
      }, 'SettingsStore');
      throw error;
    }
  },

  updateBirthdate: async (birthdate: string) => {
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('Not authenticated');

      const { data, error } = await supabase
        .from('user_settings')
        .upsert({
          user_id: user.id,
          baby_birthdate: birthdate,
          updated_at: new Date().toISOString()
        } as never, {
          onConflict: 'user_id'
        })
        .select()
        .single();

      if (error) {
        logger.error('Error updating birthdate', { error: error.message }, 'SettingsStore');
        throw error;
      }

      set({ settings: data as UserSettings });
      logger.info('Birthdate updated', { birthdate }, 'SettingsStore');
    } catch (error) {
      logger.error('Unexpected error updating birthdate', {
        error: error instanceof Error ? error.message : String(error)
      }, 'SettingsStore');
      throw error;
    }
  },

  updateBabyBirthdate: async (birthdate: string) => {
    return get().updateBirthdate(birthdate);
  },

  updateBabyProfile: async (name: string | null, birthdate: string | null) => {
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('Not authenticated');

      const trimmedName = name?.trim() ? name.trim() : null;
      const normalizedBirthdate = birthdate?.trim() ? birthdate.trim() : null;

      const { data, error } = await supabase
        .from('user_settings')
        .upsert({
          user_id: user.id,
          baby_name: trimmedName,
          baby_birthdate: normalizedBirthdate,
          updated_at: new Date().toISOString()
        } as never, {
          onConflict: 'user_id'
        })
        .select()
        .single();

      if (error) {
        logger.error('Error updating baby profile', { error: error.message }, 'SettingsStore');
        throw error;
      }

      set({ settings: data as UserSettings });
      logger.info('Baby profile updated', { hasName: !!trimmedName, hasBirthdate: !!normalizedBirthdate }, 'SettingsStore');
    } catch (error) {
      logger.error('Unexpected error updating baby profile', {
        error: error instanceof Error ? error.message : String(error)
      }, 'SettingsStore');
      throw error;
    }
  },

  updateReminderSettings: async (reminderSettings) => {
    console.log('[SettingsStore] Updating reminder settings:', reminderSettings);
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('Not authenticated');

      // Use upsert to handle case where settings record doesn't exist yet
      const { data, error } = await supabase
        .from('user_settings')
        .upsert({
          user_id: user.id,
          reminder_email: reminderSettings.reminder_email,
          reminders_enabled: reminderSettings.reminders_enabled,
          reminder_time: reminderSettings.reminder_time,
          timezone: reminderSettings.timezone,
          updated_at: new Date().toISOString()
        } as never, {
          onConflict: 'user_id'
        })
        .select()
        .single();

      if (error) {
        console.error('[SettingsStore] Error updating reminder settings:', error.message, error.code, error.details);
        logger.error('Error updating reminder settings', { error: error.message }, 'SettingsStore');
        throw error;
      }

      console.log('[SettingsStore] Reminder settings updated successfully');
      set({ settings: data as UserSettings });
      logger.info('Reminder settings updated', reminderSettings, 'SettingsStore');
    } catch (error) {
      console.error('[SettingsStore] Unexpected error updating reminder settings:', error);
      logger.error('Unexpected error updating reminder settings', {
        error: error instanceof Error ? error.message : String(error)
      }, 'SettingsStore');
      throw error;
    }
  },

  generateInviteCode: async () => {
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('Not authenticated');

      // Generate a 6-digit code
      const inviteCode = Math.floor(100000 + Math.random() * 900000).toString();

      const { data, error } = await supabase
        .from('user_settings')
        .update({
          invite_code: inviteCode,
          updated_at: new Date().toISOString()
        } as never)
        .eq('user_id', user.id)
        .select()
        .single();

      if (error) {
        logger.error('Error generating invite code', { error: error.message }, 'SettingsStore');
        throw error;
      }

      set({ settings: data as UserSettings });
      logger.info('Invite code generated', { inviteCode }, 'SettingsStore');
      return inviteCode;
    } catch (error) {
      logger.error('Unexpected error generating invite code', {
        error: error instanceof Error ? error.message : String(error)
      }, 'SettingsStore');
      throw error;
    }
  },

  joinWithCode: async (inviteCode: string) => {
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('Not authenticated');

      const cleanCode = inviteCode.trim();
      console.log('Looking for invite code:', cleanCode);

      // Prefer the server-side RPC so invite codes don't require broad SELECT RLS
      const { data, error: rpcError } = await supabase.rpc(
        'join_album_by_code' as never,
        { p_code: cleanCode } as never
      );

      if (!rpcError) {
        if (data && typeof data === 'object' && 'success' in data && !(data as { success: boolean }).success) {
          throw new Error((data as { error?: string }).error || 'Invalid invite code');
        }
        logger.info('Successfully joined account via RPC', {}, 'SettingsStore');
        return;
      }

      const rpcMsg = rpcError.message || '';
      const isRpcMissing =
        rpcError.code === '42883' ||
        rpcError.code === 'PGRST202' ||
        rpcMsg.toLowerCase().includes('could not find the function') ||
        rpcMsg.toLowerCase().includes('does not exist');

      if (!isRpcMissing) {
        logger.error('Error joining with code via RPC', { error: rpcMsg, code: rpcError.code }, 'SettingsStore');
        throw new Error(rpcMsg || 'Failed to join with invite code');
      }

      // Fallback to direct query if the RPC migration hasn't been deployed yet
      const { data: ownerSettings, error: findError } = await supabase
        .from('user_settings')
        .select('user_id')
        .eq('invite_code', cleanCode)
        .single();

      console.log('Query result:', { ownerSettings, error: findError });

      if (findError) {
        console.error('Database error finding invite code:', findError);
        throw new Error(`Database error: ${findError.message}`);
      }

      if (!ownerSettings) {
        throw new Error('Invalid invite code - no matching user found');
      }

      const ownerUserId = (ownerSettings as { user_id: string }).user_id;

      if (ownerUserId === user.id) {
        throw new Error('You cannot join your own account');
      }

      // Create the share relationship
      const { error: shareError } = await supabase
        .from('user_shares')
        .insert({
          owner_user_id: ownerUserId,
          shared_user_id: user.id
        } as never);

      if (shareError) {
        if (shareError.code === '23505') {
          throw new Error('You are already connected to this account');
        }
        logger.error('Error creating share', { error: shareError.message }, 'SettingsStore');
        throw shareError;
      }

      logger.info('Successfully joined account', { ownerUserId }, 'SettingsStore');
    } catch (error) {
      logger.error('Unexpected error joining with code', {
        error: error instanceof Error ? error.message : String(error)
      }, 'SettingsStore');
      throw error;
    }
  },

  getSharedUsers: async () => {
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('Not authenticated');

      // Get users who have joined this user's account
      const { data: shares, error } = await supabase
        .from('user_shares')
        .select('shared_user_id')
        .eq('owner_user_id', user.id);

      if (error) {
        logger.error('Error fetching shared users', { error: error.message }, 'SettingsStore');
        throw error;
      }

      // Get user details from auth.users (this requires a server-side function in production)
      // For now, just return the user IDs
      return (shares || []).map((share: { shared_user_id: string }) => ({
        user_id: share.shared_user_id,
        email: null // Would need server-side function to get email
      }));
    } catch (error) {
      logger.error('Unexpected error fetching shared users', {
        error: error instanceof Error ? error.message : String(error)
      }, 'SettingsStore');
      throw error;
    }
  },

  removeSharedUser: async (sharedUserId: string) => {
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('Not authenticated');

      const { data, error } = await supabase
        .from('user_shares')
        .delete()
        .eq('owner_user_id', user.id)
        .eq('shared_user_id', sharedUserId)
        .select();

      if (error) {
        logger.error('Error removing shared user', { error: error.message }, 'SettingsStore');
        throw error;
      }

      if (!data || data.length === 0) {
        throw new Error('Could not remove shared user — no matching share record was deleted.');
      }

      logger.info('Shared user removed', { sharedUserId }, 'SettingsStore');
    } catch (error) {
      logger.error('Unexpected error removing shared user', {
        error: error instanceof Error ? error.message : String(error)
      }, 'SettingsStore');
      throw error;
    }
  },

  leaveSharedAlbum: async (shareId: string) => {
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('Not authenticated');

      const { data, error } = await supabase
        .from('user_shares')
        .delete()
        .eq('id', shareId)
        .eq('shared_user_id', user.id)
        .select();

      if (error) {
        logger.error('Error leaving shared album', { error: error.message }, 'SettingsStore');
        throw error;
      }

      if (!data || data.length === 0) {
        throw new Error('Could not leave shared album — no matching share record was found.');
      }

      logger.info('Left shared album', { shareId }, 'SettingsStore');
    } catch (error) {
      logger.error('Unexpected error leaving shared album', {
        error: error instanceof Error ? error.message : String(error)
      }, 'SettingsStore');
      throw error;
    }
  },

  getJoinedAccount: async () => {
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('Not authenticated');

      console.log('[SettingsStore] Checking if user has joined an account, user ID:', user.id);

      // Check if this user has joined another account (they are the shared_user)
      const { data: share, error } = await supabase
        .from('user_shares')
        .select('id, owner_user_id')
        .eq('shared_user_id', user.id)
        .maybeSingle();

      console.log('[SettingsStore] Joined account check result:', { share, error: error?.message });

      if (error) {
        logger.error('Error checking joined account', { error: error.message }, 'SettingsStore');
        return null;
      }

      return share as { id: string; owner_user_id: string } | null;
    } catch (error) {
      logger.error('Unexpected error checking joined account', {
        error: error instanceof Error ? error.message : String(error)
      }, 'SettingsStore');
      return null;
    }
  },
}));
