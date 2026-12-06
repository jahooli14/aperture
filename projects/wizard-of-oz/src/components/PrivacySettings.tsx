import { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Shield, Lock, Eye, EyeOff, Download, ChevronRight, AlertCircle, Baby, Bell, BellRing, Users, Copy, RefreshCw, Wand2, LogOut, X } from 'lucide-react';
import { usePhotoStore } from '../stores/usePhotoStore';
import { useAuthStore } from '../stores/useAuthStore';
import { getTodayLocalDateString } from '../lib/dateUtils';
import { useSettingsStore } from '../stores/useSettingsStore';
import { subscribeToPushNotifications, unsubscribeFromPushNotifications, getPushSubscriptionStatus, isPushNotificationSupported } from '../lib/notifications';

interface PrivacySettingsProps {
  onClose: () => void;
  onJoinSuccess?: () => void;
}

const PRIVACY_MODE_KEY = 'wizard-privacy-mode';
const PASSCODE_KEY = 'wizard-passcode';

export function PrivacySettings({ onClose, onJoinSuccess }: PrivacySettingsProps) {
  const { user } = useAuthStore();
  const { photos, fetchPhotos, reAlignAllStoredPhotos } = usePhotoStore();
  const {
    settings,
    updateBabyProfile,
    updateReminderSettings,
    generateInviteCode,
    getSharedUsers,
    removeSharedUser,
    joinWithCode,
    leaveSharedAlbum,
    getJoinedAccount,
  } = useSettingsStore();
  const [privacyMode, setPrivacyMode] = useState(false);
  const [hasPasscode, setHasPasscode] = useState(false);
  const [showPasscodeSetup, setShowPasscodeSetup] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [passcodeError, setPasscodeError] = useState('');
  const [babyName, setBabyName] = useState('');
  const [birthdate, setBirthdate] = useState('');
  const [saving, setSaving] = useState(false);
  const [reminderEmail, setReminderEmail] = useState('');
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const [reminderTime, setReminderTime] = useState('18:00');
  const [savingReminders, setSavingReminders] = useState(false);
  const [pushNotificationsEnabled, setPushNotificationsEnabled] = useState(false);
  const [pushNotificationsSupported, setPushNotificationsSupported] = useState(false);
  const [enablingPushNotifications, setEnablingPushNotifications] = useState(false);
  const [pushStatusChecked, setPushStatusChecked] = useState(false);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [sharedUsers, setSharedUsers] = useState<Array<{ user_id: string; email: string | null }>>([]);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [joinedAccount, setJoinedAccount] = useState<{ id: string; owner_user_id: string } | null>(null);
  const [leavingAlbum, setLeavingAlbum] = useState(false);
  const [fixingCorners, setFixingCorners] = useState(false);
  const [fixProgress, setFixProgress] = useState<{ done: number; total: number } | null>(null);
  const [fixResult, setFixResult] = useState<{ aligned: number; skipped: number; failed: number } | null>(null);
  const [fixError, setFixError] = useState<string | null>(null);

  const realignableCount = useMemo(() => {
    return photos.reduce((n, p) => {
      if (!p.eye_coordinates || !p.original_url) return n;
      if (p.aligned_url && p.original_url === p.aligned_url) return n;
      return n + 1;
    }, 0);
  }, [photos]);

  const handleFixCorners = async () => {
    setFixingCorners(true);
    setFixResult(null);
    setFixError(null);
    setFixProgress({ done: 0, total: realignableCount });
    try {
      const result = await reAlignAllStoredPhotos((done, total) => setFixProgress({ done, total }));
      setFixResult({ aligned: result.aligned, skipped: result.skipped, failed: result.failed });
    } catch (err) {
      setFixError(err instanceof Error ? err.message : 'Failed to re-align photos. Please try again.');
    } finally {
      setFixingCorners(false);
      setFixProgress(null);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const savedPrivacyMode = localStorage.getItem(PRIVACY_MODE_KEY) === 'true';
    const savedPasscode = localStorage.getItem(PASSCODE_KEY);
    setPrivacyMode(savedPrivacyMode);
    setHasPasscode(!!savedPasscode);
  }, []);

  useEffect(() => {
    if (settings?.baby_name !== undefined && settings?.baby_name !== null) {
      setBabyName(settings.baby_name);
    }
    if (settings?.baby_birthdate) {
      setBirthdate(settings.baby_birthdate);
    }
    if (settings?.reminder_email) {
      setReminderEmail(settings.reminder_email);
    } else if (user?.email) {
      setReminderEmail((prev) => prev || user.email || '');
    }
    if (settings?.reminders_enabled !== undefined) {
      setRemindersEnabled(settings.reminders_enabled);
    }
    if (settings?.reminder_time) {
      setReminderTime(settings.reminder_time);
    }
  }, [settings, user?.email]);

  // Check push notification status only once on first render
  // Use a lazy approach to avoid blocking app load
  useEffect(() => {
    if (pushStatusChecked) return;

    // Delay check slightly to not block initial render
    const timer = setTimeout(async () => {
      try {
        const supported = isPushNotificationSupported();
        setPushNotificationsSupported(supported);

        if (supported) {
          const status = await getPushSubscriptionStatus();
          setPushNotificationsEnabled(status.subscribed);
        }
        setPushStatusChecked(true);
      } catch (error) {
        // Silently fail - push notifications just won't be available
        console.warn('Push notifications not available:', error);
        setPushNotificationsSupported(false);
        setPushStatusChecked(true);
      }
    }, 100);

    return () => clearTimeout(timer);
  }, [pushStatusChecked]);

  // Load shared users and check if user has joined another account
  useEffect(() => {
    async function loadSharingInfo() {
      try {
        const [users, joined] = await Promise.all([
          getSharedUsers(),
          getJoinedAccount()
        ]);
        setSharedUsers(users);
        setJoinedAccount(joined);
      } catch (error) {
        console.warn('Could not load sharing info:', error);
      }
    }
    loadSharingInfo();
  }, [getSharedUsers, getJoinedAccount]);

  const handlePrivacyModeToggle = () => {
    const newValue = !privacyMode;
    setPrivacyMode(newValue);
    localStorage.setItem(PRIVACY_MODE_KEY, String(newValue));
  };

  const handleSetPasscode = () => {
    if (passcode.length < 4) {
      setPasscodeError('Passcode must be at least 4 digits');
      return;
    }
    if (passcode !== confirmPasscode) {
      setPasscodeError('Passcodes do not match');
      return;
    }
    localStorage.setItem(PASSCODE_KEY, passcode);
    setHasPasscode(true);
    setShowPasscodeSetup(false);
    setPasscode('');
    setConfirmPasscode('');
    setPasscodeError('');
  };

  const handleRemovePasscode = () => {
    if (confirm('Are you sure you want to remove your passcode?')) {
      localStorage.removeItem(PASSCODE_KEY);
      setHasPasscode(false);
    }
  };

  const handleSaveBabyProfile = async () => {
    if (!babyName.trim() && !birthdate) return;

    try {
      setSaving(true);
      await updateBabyProfile(babyName.trim() || null, birthdate || null);
      setSaving(false);
    } catch (error) {
      setSaving(false);
      console.error('Baby profile save error:', error);
      alert('Failed to save baby profile. Please try again.');
    }
  };

  const handleSaveReminders = async () => {
    const emailToSave = reminderEmail.trim() || user?.email || '';
    if (emailToSave && !emailToSave.includes('@')) {
      alert('Please enter a valid email address');
      return;
    }

    try {
      setSavingReminders(true);
      await updateReminderSettings({
        reminder_email: emailToSave,
        reminders_enabled: remindersEnabled,
        reminder_time: reminderTime,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      setSavingReminders(false);
    } catch (error) {
      setSavingReminders(false);
      console.error('Reminder settings save error:', error);
      alert('Failed to save reminder settings. Please try again.');
    }
  };

  const handleTogglePushNotifications = async () => {
    try {
      setEnablingPushNotifications(true);

      if (pushNotificationsEnabled) {
        // Unsubscribe
        await unsubscribeFromPushNotifications();
        setPushNotificationsEnabled(false);
      } else {
        // Subscribe
        const subscription = await subscribeToPushNotifications();
        setPushNotificationsEnabled(!!subscription);

        if (!subscription) {
          alert('Could not enable push notifications.\n\nPossible reasons:\n• Notification permission was denied\n• On iOS, add Pupils to your Home Screen first');
        }
      }
    } catch (error) {
      console.error('Push notification error:', error);
      alert('Failed to enable push notifications. Please check your browser notification permissions and try again.');
    } finally {
      setEnablingPushNotifications(false);
    }
  };

  const handleGenerateCode = async () => {
    try {
      setGeneratingCode(true);
      await generateInviteCode();
      setGeneratingCode(false);
    } catch (error) {
      setGeneratingCode(false);
      console.error('Error generating code:', error);
      alert('Failed to generate invite code. Please try again.');
    }
  };

  const handleCopyCode = () => {
    if (settings?.invite_code) {
      navigator.clipboard.writeText(settings.invite_code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleRemoveSharedUser = async (userId: string) => {
    if (confirm("Remove this user's access to your photos?")) {
      try {
        await removeSharedUser(userId);
        const users = await getSharedUsers();
        setSharedUsers(users);
      } catch (error) {
        console.error('Error removing user:', error);
        alert('Failed to remove user. Please try again.');
      }
    }
  };

  const handleJoinAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim() || joinCode.length !== 6) return;

    setJoining(true);
    setJoinError('');

    try {
      await joinWithCode(joinCode.trim());
      // Update joined account state
      const joined = await getJoinedAccount();
      setJoinedAccount(joined);
      await fetchPhotos();
      setJoinCode('');
      setJoining(false);
      if (onJoinSuccess) {
        onJoinSuccess();
      }
      alert('Successfully joined the shared album! You should now see shared photos.');
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Failed to join with code');
      setJoining(false);
    }
  };

  const handleLeaveAlbum = async () => {
    if (!joinedAccount) return;
    if (!confirm('Leave this shared album? You will no longer see photos shared by the album owner.')) {
      return;
    }

    try {
      setLeavingAlbum(true);
      await leaveSharedAlbum(joinedAccount.id);
      setJoinedAccount(null);
      await fetchPhotos();
    } catch (error) {
      console.error('Error leaving shared album:', error);
      alert(error instanceof Error ? error.message : 'Failed to leave shared album. Please try again.');
    } finally {
      setLeavingAlbum(false);
    }
  };

  const handleExportData = () => {
    const data = {
      exportDate: new Date().toISOString(),
      photoCount: photos.length,
      photos: photos.map(photo => ({
        id: photo.id,
        uploadDate: photo.upload_date,
        createdAt: photo.created_at,
        hasEyeDetection: !!photo.eye_coordinates,
        isAligned: !!photo.aligned_url,
      })),
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wizard-of-oz-data-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const inputClassName =
    'w-full px-3.5 py-2.5 border border-linen-200 bg-linen-50/50 rounded-xl text-ink-900 placeholder:text-ink-400 focus:bg-white focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-200 transition-all text-base';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-settings-title"
      className="fixed inset-0 z-50 bg-ink-900/45 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className="bg-linen-50 rounded-3xl border border-linen-200/80 w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-elevated"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-linen-50/95 backdrop-blur-md border-b border-linen-200/80 px-5 sm:px-6 py-4 rounded-t-3xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-sage-50 border border-sage-200/80 rounded-full flex items-center justify-center">
                <Shield className="w-5 h-5 text-sage-600" />
              </div>
              <h2 id="privacy-settings-title" className="font-serif text-xl font-semibold text-ink-900 tracking-tight">
                Privacy &amp; Settings
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="flex items-center justify-center min-w-[40px] min-h-[40px] text-ink-400 hover:text-ink-900 hover:bg-linen-200/60 rounded-full transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 space-y-4">
          {/* Privacy Mode */}
          <div className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3.5 flex-1">
                <div className="w-10 h-10 bg-linen-100 border border-linen-200 rounded-full flex items-center justify-center flex-shrink-0">
                  {privacyMode ? (
                    <EyeOff className="w-5 h-5 text-ink-700" />
                  ) : (
                    <Eye className="w-5 h-5 text-ink-700" />
                  )}
                </div>
                <div className="flex-1">
                  <h3 className="font-serif text-lg font-semibold text-ink-900 mb-1">
                    Privacy Mode
                  </h3>
                  <p className="text-sm text-ink-500 leading-relaxed">
                    Hide photo thumbnails in gallery view. Photos will show as blurred until tapped.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handlePrivacyModeToggle}
                aria-label="Toggle privacy mode"
                className="relative flex items-center justify-center flex-shrink-0 min-w-[44px] min-h-[44px] cursor-pointer rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 focus:ring-offset-2"
              >
                <div
                  className={`relative inline-flex h-6 w-11 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                    privacyMode ? 'bg-primary-600' : 'bg-linen-200'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      privacyMode ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </div>
              </button>
            </div>
          </div>

          {/* Baby's Profile (Name & Birthdate) */}
          <div className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-5 sm:p-6">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 bg-gold-50 border border-gold-200/80 rounded-full flex items-center justify-center flex-shrink-0">
                <Baby className="w-5 h-5 text-gold-600" />
              </div>
              <div className="flex-1">
                <h3 className="font-serif text-lg font-semibold text-ink-900 mb-1">
                  Baby's Profile
                </h3>
                <p className="text-sm text-ink-500 mb-4 leading-relaxed">
                  Personalize the app and show your baby's age on photos
                </p>
                <div className="space-y-3">
                  <div>
                    <label htmlFor="babyNameInput" className="block text-xs font-medium text-ink-700 mb-1.5">
                      Baby's Name
                    </label>
                    <input
                      id="babyNameInput"
                      type="text"
                      value={babyName}
                      onChange={(e) => setBabyName(e.target.value)}
                      placeholder="e.g. Maya"
                      maxLength={50}
                      className={inputClassName}
                    />
                  </div>
                  <div>
                    <label htmlFor="babyBirthdateInput" className="block text-xs font-medium text-ink-700 mb-1.5">
                      Baby's Birthdate
                    </label>
                    <input
                      id="babyBirthdateInput"
                      type="date"
                      value={birthdate}
                      onChange={(e) => setBirthdate(e.target.value)}
                      max={getTodayLocalDateString()}
                      className={`${inputClassName} tabular-nums`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveBabyProfile}
                    disabled={(!babyName.trim() && !birthdate) || saving}
                    className="w-full px-4 py-2.5 bg-primary-600 hover:bg-primary-700 active:bg-primary-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl shadow-soft transition-colors"
                  >
                    {saving ? 'Saving...' : 'Save Baby Profile'}
                  </button>
                </div>
                {(settings?.baby_name || settings?.baby_birthdate) && (
                  <p className="text-xs text-sage-700 bg-sage-50 border border-sage-200/70 rounded-xl px-3 py-2 mt-3 tabular-nums">
                    ✓{' '}
                    {[
                      settings?.baby_name ? `Name: ${settings.baby_name}` : null,
                      settings?.baby_birthdate
                        ? `Born ${new Date(settings.baby_birthdate + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Daily Reminders */}
          <div className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-5 sm:p-6">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 bg-primary-50 border border-primary-200/70 rounded-full flex items-center justify-center flex-shrink-0">
                <Bell className="w-5 h-5 text-primary-600" />
              </div>
              <div className="flex-1">
                <h3 className="font-serif text-lg font-semibold text-ink-900 mb-1">
                  Daily Photo Reminders
                </h3>
                <p className="text-sm text-ink-500 mb-4 leading-relaxed">
                  Delivered via <strong className="text-ink-700 font-medium">Push Notifications</strong> if you haven't uploaded today's photo yet
                </p>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-ink-700 mb-1.5">
                      Reminder Time
                    </label>
                    <input
                      type="time"
                      value={reminderTime}
                      onChange={(e) => setReminderTime(e.target.value)}
                      className={`${inputClassName} tabular-nums`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-ink-700 mb-1.5">
                      Account Email (optional)
                    </label>
                    <input
                      type="email"
                      value={reminderEmail}
                      onChange={(e) => setReminderEmail(e.target.value)}
                      placeholder="you@example.com"
                      className={inputClassName}
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <label className="text-sm font-medium text-ink-900">
                      Enable daily push reminders
                    </label>
                    <button
                      type="button"
                      onClick={() => setRemindersEnabled(!remindersEnabled)}
                      aria-label="Toggle daily push reminders"
                      className="relative flex items-center justify-center flex-shrink-0 min-w-[44px] min-h-[44px] cursor-pointer rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 focus:ring-offset-2"
                    >
                      <div
                        className={`relative inline-flex h-6 w-11 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                          remindersEnabled ? 'bg-primary-600' : 'bg-linen-200'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                            remindersEnabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </div>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveReminders}
                    disabled={savingReminders}
                    className="w-full px-4 py-2.5 bg-primary-600 hover:bg-primary-700 active:bg-primary-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl shadow-soft transition-colors"
                  >
                    {savingReminders ? 'Saving...' : 'Save Reminder Settings'}
                  </button>

                  {settings?.reminders_enabled && (
                    <p className="text-xs text-sage-700 bg-sage-50 border border-sage-200/70 rounded-xl px-3 py-2 tabular-nums">
                      ✓ Push reminders scheduled at {settings.reminder_time} in your timezone
                      {pushNotificationsSupported && !pushNotificationsEnabled
                        ? ' — enable Push Notifications below to receive them on this device.'
                        : ''}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Push Notifications */}
          {pushNotificationsSupported && (
            <div className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-5 sm:p-6">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 bg-primary-50 border border-primary-200/70 rounded-full flex items-center justify-center flex-shrink-0">
                  <BellRing className="w-5 h-5 text-primary-600" />
                </div>
                <div className="flex-1">
                  <h3 className="font-serif text-lg font-semibold text-ink-900 mb-1">
                    Push Notifications
                  </h3>
                  <p className="text-sm text-ink-500 mb-3 leading-relaxed">
                    Daily reminders are delivered to this device via push notifications
                  </p>

                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-ink-900">
                        {pushNotificationsEnabled ? 'Enabled' : 'Disabled'}
                      </p>
                      <p className="text-xs text-ink-500 mt-0.5">
                        {pushNotificationsEnabled
                          ? "You'll receive instant notifications"
                          : 'Enable to get instant reminders'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleTogglePushNotifications}
                      disabled={enablingPushNotifications}
                      aria-label="Toggle push notifications"
                      className="relative flex items-center justify-center flex-shrink-0 min-w-[44px] min-h-[44px] cursor-pointer rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <div
                        className={`relative inline-flex h-6 w-11 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                          pushNotificationsEnabled ? 'bg-primary-600' : 'bg-linen-200'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                            pushNotificationsEnabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </div>
                    </button>
                  </div>

                  {pushNotificationsEnabled && (
                    <div className="mt-3 p-3 bg-sage-50 border border-sage-200/80 rounded-xl">
                      <p className="text-xs text-sage-700 leading-relaxed">
                        ✓ Push notifications are active. You'll receive reminders even when the app is closed.
                      </p>
                    </div>
                  )}

                  {!pushNotificationsEnabled && (
                    <div className="mt-3 p-3 bg-linen-50 border border-linen-200/80 rounded-xl">
                      <p className="text-xs text-ink-500 leading-relaxed">
                        Tip: Push notifications work even when you're not in the app. Perfect for daily reminders after 5pm!
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Join Shared Album */}
          <div className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-5 sm:p-6">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 bg-sage-50 border border-sage-200/80 rounded-full flex items-center justify-center flex-shrink-0">
                <Users className="w-5 h-5 text-sage-600" />
              </div>
              <div className="flex-1">
                <h3 className="font-serif text-lg font-semibold text-ink-900 mb-1">
                  Join Shared Album
                </h3>

                {joinedAccount ? (
                  <div className="space-y-3 mt-2">
                    <div className="p-3.5 bg-sage-50 border border-sage-200 rounded-2xl">
                      <p className="text-sm text-sage-700 font-medium flex items-center gap-2">
                        <span className="w-2 h-2 bg-sage-600 rounded-full"></span>
                        Connected to a shared album
                      </p>
                      <p className="text-xs text-sage-600 mt-1 font-mono">
                        Owner ID: {joinedAccount.owner_user_id.slice(0, 8)}...
                      </p>
                    </div>
                    <p className="text-xs text-ink-500 leading-relaxed">
                      You can see all photos uploaded by the album owner and any other connected users.
                    </p>
                    <button
                      type="button"
                      onClick={handleLeaveAlbum}
                      disabled={leavingAlbum}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-red-50/90 hover:bg-red-100 text-red-700 border border-red-200/80 disabled:opacity-50 disabled:cursor-not-allowed font-medium text-sm rounded-xl transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      {leavingAlbum ? 'Leaving...' : 'Leave Shared Album'}
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="text-sm text-ink-500 mb-4 leading-relaxed">
                      Enter your partner's invite code to access their photos
                    </p>

                    <form onSubmit={handleJoinAlbum} className="space-y-3">
                      <div>
                        <label htmlFor="joinCodeSettings" className="block text-xs font-medium text-ink-700 mb-1.5">
                          6-Digit Invite Code
                        </label>
                        <input
                          id="joinCodeSettings"
                          type="text"
                          inputMode="numeric"
                          value={joinCode}
                          onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="000000"
                          maxLength={6}
                          className="w-full px-4 py-2.5 border border-linen-200 bg-linen-50/50 rounded-xl focus:bg-white focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-200 text-center text-lg tracking-[0.25em] font-mono tabular-nums text-ink-900 placeholder:text-ink-400/60 transition-all"
                        />
                      </div>

                      {joinError && (
                        <div className="p-3 bg-red-50/90 border border-red-200 rounded-xl text-red-700 text-xs">
                          {joinError}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={joining || joinCode.length !== 6}
                        className="w-full px-4 py-2.5 bg-primary-600 hover:bg-primary-700 active:bg-primary-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl shadow-soft transition-colors"
                      >
                        {joining ? 'Joining...' : 'Join Album'}
                      </button>
                    </form>

                    <div className="mt-3 p-3 bg-gold-50 border border-gold-200/80 rounded-xl">
                      <p className="text-xs text-ink-700 leading-relaxed">
                        <strong className="font-semibold text-ink-900">Not seeing photos?</strong> You need to enter your partner's invite code to see their photos. Ask them to generate a code in their Settings.
                      </p>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Shared Access */}
          <div className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-5 sm:p-6">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 bg-primary-50 border border-primary-200/70 rounded-full flex items-center justify-center flex-shrink-0">
                <Users className="w-5 h-5 text-primary-600" />
              </div>
              <div className="flex-1">
                <h3 className="font-serif text-lg font-semibold text-ink-900 mb-1">
                  Shared Access
                </h3>
                <p className="text-sm text-ink-500 mb-4 leading-relaxed">
                  Invite your partner to access and upload photos
                </p>

                {!settings?.invite_code ? (
                  <button
                    type="button"
                    onClick={handleGenerateCode}
                    disabled={generatingCode}
                    className="flex items-center justify-center gap-2 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 active:bg-primary-800 disabled:opacity-50 text-white rounded-xl text-sm font-semibold shadow-soft transition-colors"
                  >
                    <RefreshCw className={`w-4 h-4 ${generatingCode ? 'animate-spin' : ''}`} />
                    {generatingCode ? 'Generating...' : 'Generate Invite Code'}
                  </button>
                ) : (
                  <div className="space-y-3">
                    <div className="bg-linen-50 border border-linen-200 rounded-2xl p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-medium text-ink-500 mb-1">Your Invite Code</p>
                          <p className="text-2xl sm:text-3xl font-bold text-primary-700 font-mono tracking-[0.25em] tabular-nums">
                            {settings.invite_code}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyCode}
                          aria-label="Copy invite code"
                          className="flex items-center justify-center min-w-[44px] min-h-[44px] bg-white border border-linen-200 hover:bg-linen-100 active:bg-linen-200 rounded-xl shadow-soft transition-colors"
                        >
                          <Copy className="w-5 h-5 text-primary-600" />
                        </button>
                      </div>
                      {copiedCode && (
                        <p className="text-xs text-sage-700 font-medium mt-2">✓ Copied to clipboard!</p>
                      )}
                    </div>

                    <p className="text-xs text-ink-500 leading-relaxed">
                      Share this code with your partner. They can enter it when they first open the app to access your shared photos.
                    </p>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleGenerateCode}
                        disabled={generatingCode}
                        className="flex-1 px-3 py-2.5 bg-linen-100 hover:bg-linen-200/80 text-ink-700 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-1.5"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${generatingCode ? 'animate-spin' : ''}`} />
                        New Code
                      </button>
                    </div>

                    {sharedUsers.length > 0 && (
                      <div className="mt-4 pt-4 border-t border-linen-200/80">
                        <p className="text-xs font-semibold text-ink-700 mb-2.5">
                          Connected Users ({sharedUsers.length})
                        </p>
                        <div className="space-y-2">
                          {sharedUsers.map(sharedUser => (
                            <div
                              key={sharedUser.user_id}
                              className="flex items-center justify-between bg-linen-50 border border-linen-200/70 rounded-xl px-3 py-2.5"
                            >
                              <span className="text-sm text-ink-700 font-mono">
                                User ID: {sharedUser.user_id.slice(0, 8)}...
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveSharedUser(sharedUser.user_id)}
                                className="text-xs text-red-600 hover:text-red-700 font-semibold px-2 py-1 rounded-lg hover:bg-red-50 transition-colors"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Passcode Lock */}
          <div className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-5 sm:p-6">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 bg-linen-100 border border-linen-200 rounded-full flex items-center justify-center flex-shrink-0">
                <Lock className="w-5 h-5 text-ink-700" />
              </div>
              <div className="flex-1">
                <h3 className="font-serif text-lg font-semibold text-ink-900 mb-1">
                  App Lock
                </h3>
                <p className="text-sm text-ink-500 mb-3 leading-relaxed">
                  Require a passcode to open the app
                </p>

                {!showPasscodeSetup ? (
                  <div className="space-y-2">
                    {hasPasscode ? (
                      <div className="flex items-center justify-between bg-sage-50 border border-sage-200/80 rounded-xl px-3.5 py-2.5">
                        <div className="text-sm text-sage-700 font-medium flex items-center gap-2">
                          <div className="w-2 h-2 bg-sage-600 rounded-full" />
                          Passcode enabled
                        </div>
                        <button
                          type="button"
                          onClick={handleRemovePasscode}
                          className="text-xs text-red-600 hover:text-red-700 font-semibold px-2.5 py-1 rounded-lg hover:bg-red-50 transition-colors"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowPasscodeSetup(true)}
                        className="inline-flex items-center gap-1.5 text-sm text-primary-600 hover:text-primary-700 font-semibold transition-colors"
                      >
                        <span>Set up passcode</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3 mt-2">
                    <div>
                      <label className="block text-xs font-medium text-ink-700 mb-1.5">
                        Enter Passcode (4+ digits)
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value.replace(/\D/g, ''))}
                        className={inputClassName}
                        placeholder="••••"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-ink-700 mb-1.5">
                        Confirm Passcode
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={confirmPasscode}
                        onChange={(e) => setConfirmPasscode(e.target.value.replace(/\D/g, ''))}
                        className={inputClassName}
                        placeholder="••••"
                      />
                    </div>
                    {passcodeError && (
                      <div className="flex items-center gap-2 text-xs text-red-600 font-medium">
                        <AlertCircle className="w-3.5 h-3.5" />
                        {passcodeError}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowPasscodeSetup(false);
                          setPasscode('');
                          setConfirmPasscode('');
                          setPasscodeError('');
                        }}
                        className="flex-1 px-3 py-2.5 bg-linen-100 hover:bg-linen-200/80 text-ink-700 rounded-xl text-sm font-medium transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSetPasscode}
                        className="flex-1 px-3 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-sm font-semibold shadow-soft transition-colors"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Data Export */}
          <div className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-5 sm:p-6">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 bg-gold-50 border border-gold-200/80 rounded-full flex items-center justify-center flex-shrink-0">
                <Download className="w-5 h-5 text-gold-600" />
              </div>
              <div className="flex-1">
                <h3 className="font-serif text-lg font-semibold text-ink-900 mb-1">
                  Export Your Data
                </h3>
                <p className="text-sm text-ink-500 mb-3 leading-relaxed">
                  Download a JSON file with your photo metadata
                </p>
                <button
                  type="button"
                  onClick={handleExportData}
                  className="text-sm text-primary-600 hover:text-primary-700 font-semibold inline-flex items-center gap-1.5 transition-colors tabular-nums"
                >
                  <span>Export data ({photos.length} photos)</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Re-align all photos to consistent eye height & soft blurred edges */}
          {realignableCount > 0 && (
            <div className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-5 sm:p-6">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 bg-primary-50 border border-primary-200/70 rounded-full flex items-center justify-center flex-shrink-0">
                  <Wand2 className="w-5 h-5 text-primary-600" />
                </div>
                <div className="flex-1">
                  <h3 className="font-serif text-lg font-semibold text-ink-900 mb-1">
                    Re-align All Photos
                  </h3>
                  <p className="text-sm text-ink-500 mb-3 leading-relaxed">
                    Lock all {realignableCount} photo{realignableCount === 1 ? '' : 's'} to the exact same eye height and replace any stretched or white edges with a soft blurred backdrop.
                  </p>
                  {fixProgress && (
                    <p className="text-sm text-ink-500 mb-2 tabular-nums">
                      Re-aligning {fixProgress.done} of {fixProgress.total}…
                    </p>
                  )}
                  {fixResult && (
                    <p className="text-sm text-sage-700 mb-2 tabular-nums">
                      Re-aligned {fixResult.aligned}
                      {fixResult.skipped > 0 ? `, ${fixResult.skipped} skipped` : ''}
                      {fixResult.failed > 0 ? `, ${fixResult.failed} failed` : ''}.
                    </p>
                  )}
                  {fixError && (
                    <p className="text-xs text-red-600 mb-2">{fixError}</p>
                  )}
                  <button
                    type="button"
                    onClick={handleFixCorners}
                    disabled={fixingCorners}
                    className="text-sm text-primary-600 hover:text-primary-700 font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                  >
                    <span>{fixingCorners ? 'Re-aligning…' : `Re-align ${realignableCount} photo${realignableCount === 1 ? '' : 's'}`}</span>
                    {!fixingCorners && <ChevronRight className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Privacy Info */}
          <div className="bg-sage-50 border border-sage-200/80 rounded-3xl p-5">
            <div className="flex items-start gap-3">
              <Shield className="w-5 h-5 text-sage-600 flex-shrink-0 mt-0.5" />
              <div>
                <h4 className="font-serif font-semibold text-sage-700 text-base mb-1.5">
                  Your Data is Private
                </h4>
                <ul className="text-xs text-sage-700/90 space-y-1.5 leading-relaxed">
                  <li>• Photos are stored securely in your private account</li>
                  <li>• Only you can access your photos</li>
                  <li>• We never share or sell your data</li>
                  <li>• All transfers are encrypted (HTTPS)</li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-linen-50/95 backdrop-blur-md border-t border-linen-200/80 px-5 sm:px-6 py-4 rounded-b-3xl">
          <motion.button
            type="button"
            onClick={onClose}
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.985 }}
            className="w-full bg-primary-600 hover:bg-primary-700 active:bg-primary-800 text-white font-semibold py-3 px-6 rounded-xl shadow-warm transition-colors min-h-[48px]"
          >
            Done
          </motion.button>
        </div>
      </motion.div>
    </div>
  );
}
