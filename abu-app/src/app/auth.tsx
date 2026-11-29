/**
 * Sign up or sign in with email and password. Afterwards, carries on to what
 * the person chose on the welcome screen (join, start a group, just me).
 * Forgot your password? opens /forgot-password. Email codes and Google sign-in come later.
 */
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';

import { authClient } from '@/auth/client';
import { Body, Button, Card, Field, Page, TopBar } from '@/components/ui';
import { useSession } from '@/state/session';
import { makeStyles } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

type Next = 'join' | 'create-group' | 'just-me';

/**
 * "Forgot your password?" shows once SolfaScores can send email: the account on Workers Paid and solfascores.com
 * set up for sending (the owner's steps, "Finishing the MVP" in docs/app-plan.md). Until then /forgot-password
 * works only for whoever opens it, to try a real email first.
 */
const FORGOT_PASSWORD = false;

export default function Auth() {
  const styles = useStyles();
  // `back`: the page to go back to once signed in (a song or a service opened from a link while signed out).
  const params = useLocalSearchParams<{ next?: Next; mode?: 'sign-in'; code?: string; back?: string }>();
  const [mode, setMode] = useState<'sign-up' | 'sign-in'>(params.mode === 'sign-in' ? 'sign-in' : 'sign-up');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  const { status, setLookingAround } = useSession();
  const [finished, setFinished] = useState(false);

  // Move on only once the app's session knows you're signed in; otherwise the
  // next screen would still see you as signed out and send you back here.
  useEffect(() => {
    if (!finished || status !== 'signedIn') return;
    if (params.next) router.replace({ pathname: `/${params.next}`, params: params.code ? { code: params.code } : {} });
    // Only a page of the app itself (never another site's address).
    else if (params.back && /^\/(song|event)\/[\w-]+$/.test(params.back)) router.replace(params.back as `/song/${string}`);
    else router.replace('/');
  }, [finished, status, params.next, params.code, params.back]);

  const signingUp = mode === 'sign-up';

  const submit = async () => {
    setError(null);
    if (signingUp && !name.trim()) return setError('Enter your name, as your choir knows you.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter your email address.');
    if (password.length < 8) return setError('Use a password of at least 8 characters.');
    setBusy(true);
    // A dropped connection throws rather than answering: say so, and let them try again.
    const result = await (signingUp
      ? authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
      : authClient.signIn.email({ email: email.trim(), password })
    ).catch(() => ({ error: { message: 'fetch', status: 0 } }));
    setBusy(false);
    if (result.error) {
      setError(friendlyAuthError(result.error.message, result.error.status, signingUp));
      return;
    }
    setLookingAround(false);
    await queryClient.invalidateQueries({ queryKey: ['me'] });
    setBusy(true);
    setFinished(true);
  };

  return (
    <Page>
      <TopBar back title={signingUp ? 'Create your account' : 'Sign in'} subtitle={intro(params.next, signingUp)} />
      <Card>
        {signingUp ? <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" placeholder="e.g. Adaeze Obi" /> : null}
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoComplete="email"
          textContentType="emailAddress"
          keyboardType="email-address"
          autoCapitalize="none"
          placeholder="you@example.com"
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={signingUp ? 'new-password' : 'current-password'}
          textContentType={signingUp ? 'newPassword' : 'password'}
          hint={signingUp ? 'At least 8 characters.' : undefined}
          onSubmitEditing={submit}
        />
        {signingUp || !FORGOT_PASSWORD ? null : (
          <Pressable
            onPress={() => router.push({ pathname: '/forgot-password', params: email.trim() ? { email: email.trim() } : {} })}
            accessibilityRole="link"
            hitSlop={8}
            style={styles.forgot}
          >
            <Text style={styles.forgotText}>Forgot your password?</Text>
          </Pressable>
        )}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label={signingUp ? 'Create account' : 'Sign in'} onPress={submit} busy={busy} />
      </Card>
      <Pressable onPress={() => (setError(null), setMode(signingUp ? 'sign-in' : 'sign-up'))} accessibilityRole="button" style={styles.switch}>
        <Body muted style={{ textAlign: 'center' }}>
          {signingUp ? 'Already have an account? ' : 'New to SolfaScores? '}
          <Text style={styles.switchStrong}>{signingUp ? 'Sign in' : 'Create an account'}</Text>
        </Body>
      </Pressable>
    </Page>
  );
}

function intro(next: Next | undefined, signingUp: boolean): string {
  if (next === 'join') return 'Then join your group with its code.';
  if (next === 'create-group') return 'Then set up your group and invite members.';
  if (next === 'just-me') return 'Then pick the part you usually sing.';
  return signingUp ? 'Learn your part, and keep your choir’s songs in one place.' : 'Welcome back.';
}

function friendlyAuthError(message: string | undefined, status: number, signingUp: boolean): string {
  const m = (message ?? '').toLowerCase();
  if (signingUp && (m.includes('exist') || status === 422)) return 'There’s already an account with that email. Sign in instead.';
  if (!signingUp && (status === 401 || m.includes('invalid'))) return 'That email and password don’t match. Check them and try again.';
  if (status === 0 || m.includes('fetch')) return 'No connection. Check your data or Wi-Fi and try again.';
  if (status === 429) return 'Too many tries. Wait a minute, then try again.';
  return message || 'Something went wrong. Try again.';
}

const useStyles = makeStyles((colors) => ({
  error: { fontFamily: fonts.bold, fontSize: 14, color: colors.danger },
  forgot: { alignSelf: 'flex-end', marginTop: -4 },
  forgotText: { fontFamily: fonts.bold, fontSize: 14, color: colors.link },
  switch: { padding: 8 },
  switchStrong: { fontFamily: fonts.heavy, color: colors.link },
}));
