import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { ApiError, apiFetch } from '@/lib/api';
import { Button, Eyebrow } from '@/components/ui';
import { PressableScale } from '@/components/motion';
import { haptic } from '@/lib/haptics';
import { DELETE_ACCOUNT_EFFECTS } from '@logbook/shared/client-copy';
import { useAnnounce } from '@/lib/a11y';

/** The typed phrase that arms the delete button. Exact, case-sensitive. */
const CONFIRM_PHRASE = 'DELETE';

/**
 * "Delete account": the web's DeleteAccountDialog, reached from the danger
 * zone in Settings → Account. Two proofs of intent: typing DELETE (can't be
 * muscle memory) and the password (can't be someone else holding the
 * phone). On success the caller ends the session.
 */
export function DeleteAccountSheet({ visible, onClose, role, onDeleted }: { visible: boolean; onClose: () => void; role: 'COACH' | 'CLIENT'; onDeleted: () => Promise<void> }) {
  const insets = useSafeAreaInsets();
  const [password, setPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useAnnounce(error);

  useEffect(() => {
    if (!visible) return;
    // This sheet is the confirm in front of the one action that can't be undone
    haptic.warning();
    setPassword('');
    setConfirmText('');
    setIsDeleting(false);
    setError(null);
  }, [visible]);

  const isArmed = confirmText === CONFIRM_PHRASE && password.length > 0;

  const remove = async () => {
    if (!isArmed || isDeleting) return;
    setIsDeleting(true);
    setError(null);
    try {
      await apiFetch('/api/me', { method: 'DELETE', body: JSON.stringify({ password }) });
      await onDeleted();
    } catch (e) {
      haptic.error();
      setError(e instanceof ApiError && (e.status === 403 || e.status === 429) ? e.message : 'Couldn’t delete the account. Nothing was changed. Try again.');
      setIsDeleting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView className="flex-1 bg-background" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View className="flex-1 px-5" style={{ paddingTop: 20, paddingBottom: insets.bottom + 16 }}>
          <View className="mb-1 flex-row items-center justify-between">
            <Text accessibilityRole="header" className="font-sans-bold text-lg tracking-tight text-foreground">Delete your account</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} disabled={isDeleting}>
              <Feather name="x" size={20} color="#737373" />
            </Pressable>
          </View>
          <Text className="mb-5 font-sans text-sm text-muted-foreground">This can’t be undone.</Text>

          <View className="gap-2">
            <Text className="font-sans text-sm leading-5 text-muted-foreground">You’ll be signed out everywhere and won’t be able to sign in again.</Text>
            <Text className="font-sans text-sm leading-5 text-muted-foreground">
              {DELETE_ACCOUNT_EFFECTS[role === 'COACH' ? 'COACH' : 'CLIENT']}
            </Text>
          </View>

          <View className="mt-5">
            <Text className="mb-2 font-sans-medium text-sm text-foreground">
              Type <Text className="font-mono-semibold">{CONFIRM_PHRASE}</Text> to confirm
            </Text>
            <TextInput
              className="min-h-12 rounded-lg border border-input bg-background px-3.5 font-mono text-base text-foreground"
              value={confirmText}
              onChangeText={setConfirmText}
              placeholder={CONFIRM_PHRASE}
              placeholderTextColor="#a3a3a3"
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              autoFocus
              editable={!isDeleting}
              accessibilityLabel={`Type ${CONFIRM_PHRASE} to confirm`}
            />
          </View>

          <View className="mt-4">
            <Eyebrow className="mb-2">Your password</Eyebrow>
            <TextInput
              accessibilityLabel="Your password"
              className="min-h-12 rounded-lg border border-input bg-background px-3.5 font-sans text-base text-foreground"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              textContentType="password"
              autoComplete="current-password"
              editable={!isDeleting}
            />
          </View>
          {error ? <Text className="mt-3 font-sans text-sm text-destructive-text">{error}</Text> : null}

          <View className="mt-6 flex-row items-center justify-end gap-2">
            <Button variant="ghost" className="min-h-11 px-4" onPress={onClose} disabled={isDeleting}>Keep my account</Button>
            <PressableScale
              onPress={remove}
              disabled={isDeleting || !isArmed}
              accessibilityRole="button"
              className={`min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-destructive px-5 ${isDeleting || !isArmed ? 'opacity-60' : ''}`}
            >
              <Feather name="trash-2" size={16} color="#fafafa" />
              <Text className="font-sans-bold text-sm uppercase tracking-[0.7px] text-destructive-foreground">Delete account</Text>
            </PressableScale>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
