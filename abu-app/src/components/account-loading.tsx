/**
 * Waiting for your profile and groups (/api/me) as a tab opens. If they couldn't load and nothing is saved on the
 * phone (a first sign-in on a bad connection), says so, with Try again and Sign out, instead of spinning for ever.
 */
import { router } from 'expo-router';
import { View } from 'react-native';

import { Body, Button, Card, ErrorText, Loading, Page } from '@/components/ui';
import { useSession } from '@/state/session';

export function AccountLoading() {
  const s = useSession();
  if (!s.meError) return <Loading />;
  return (
    <Page>
      <Card>
        <Body>Your groups didn’t load.</Body>
        <ErrorText message={s.meError} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button small label="Try again" onPress={s.retryMe} />
          <Button
            small
            kind="ghost"
            label="Sign out"
            onPress={() => {
              void s
                .signOut()
                .then(() => router.replace('/welcome'))
                .catch(() => {});
            }}
          />
        </View>
      </Card>
    </Page>
  );
}
