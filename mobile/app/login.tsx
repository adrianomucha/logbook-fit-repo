import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Redirect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SignInError, useAuth } from '@/lib/auth';
import { webUrl } from '@/lib/config';
import { Button, Eyebrow, FormError } from '@/components/ui';
import { haptic } from '@/lib/haptics';

const inputClass =
  'min-h-12 rounded-lg border border-border/60 bg-secondary/50 px-3.5 font-sans text-base text-foreground';

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { status, session, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<TextInput>(null);

  if (status === 'signed-in') {
    return <Redirect href={session?.user.role === 'COACH' ? '/coach' : '/client'} />;
  }

  const submit = async () => {
    if (busy || !email.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      haptic.success();
    } catch (e) {
      haptic.error();
      setError(e instanceof SignInError ? e.message : 'Something went wrong. Try again.');
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView className="flex-1 bg-background" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24, paddingHorizontal: 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <View className="mb-8">
          <View className="mb-2 flex-row items-center gap-1.5">
            <View className="h-1.5 w-1.5 rounded-full bg-brand" />
            <Eyebrow>Welcome back</Eyebrow>
          </View>
          <Text accessibilityRole="header" className="font-sans-bold text-4xl uppercase leading-[38px] tracking-tight text-foreground">
            Sign in
          </Text>
          <Text className="mt-3 font-sans text-sm leading-5 text-muted-foreground">Pick up where you left off.</Text>
        </View>

        <View className="gap-5">
          <View className="gap-2">
            <Eyebrow>Email</Eyebrow>
            {/* The eyebrow above isn't tied to the field in React Native: name it here */}
            <TextInput
              accessibilityLabel="Email"
              className={inputClass}
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor="#737373"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="emailAddress"
              autoComplete="email"
              returnKeyType="next"
              // "Next" moves to the password field and keeps the keyboard up
              submitBehavior="submit"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
          </View>
          <View className="gap-2">
            <View className="flex-row items-baseline justify-between">
              <Eyebrow>Password</Eyebrow>
              <Pressable
                onPress={() => WebBrowser.openBrowserAsync(webUrl('/forgot-password'))}
                hitSlop={16}
                accessibilityRole="link"
                className="active:opacity-60"
              >
                <Eyebrow>Forgot password?</Eyebrow>
              </Pressable>
            </View>
            <TextInput
              ref={passwordRef}
              accessibilityLabel="Password"
              className={inputClass}
              value={password}
              onChangeText={setPassword}
              placeholder="Your password"
              placeholderTextColor="#737373"
              secureTextEntry
              textContentType="password"
              autoComplete="current-password"
              returnKeyType="go"
              onSubmitEditing={submit}
            />
          </View>

          {error ? <FormError>{error}</FormError> : null}

          <Button variant="primary" onPress={submit} loading={busy} disabled={!email.trim() || !password}>
            Sign in
          </Button>
        </View>

        <Text className="mt-10 text-center font-sans text-xs leading-5 text-muted-foreground">
          New to Logbook? Ask your coach for their invite link. That's how accounts are created.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
