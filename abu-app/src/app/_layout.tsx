// Import each weight from its own path: the package index pulls in every weight and italic.
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Figtree_800ExtraBold } from '@expo-google-fonts/figtree/800ExtraBold';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono/500Medium';
import { JetBrainsMono_700Bold } from '@expo-google-fonts/jetbrains-mono/700Bold';
import { Marcellus_400Regular } from '@expo-google-fonts/marcellus/400Regular';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useFonts } from 'expo-font';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import { NowPlayingProvider } from '@/audio/now-playing';
import { BrandSunrise, BrandTile } from '@/components/brand';
import { ConnectionBars } from '@/components/connection-bars';
import { useKeepOffline } from '@/lib/keep-offline';
import { persistOptions, queryClient } from '@/lib/offline';
import { startPwa } from '@/lib/pwa';
import { isMissingAppFile, reloadForUpdate } from '@/lib/stale-app';
import { AnimatedSplash, MARK_WIDTH } from '@/splash/animated-splash';
import { SessionProvider } from '@/state/session';
import { ThemeProvider, useTheme } from '@/theme/theme';
import { brand } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync();

/** Saves songs and song orders for upcoming services while online (see src/lib/keep-offline.ts). */
function KeepOffline() {
  useKeepOffline();
  return null;
}

/**
 * A page that couldn't open. A page's file gone in an update (a phone still running the app from before): the app
 * loads itself as it is now, once (src/lib/stale-app.ts). Anything else: what happened, with Try again and Reload,
 * never a blank page.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const missing = isMissingAppFile(error);
  const [reloading] = useState(() => missing && reloadForUpdate());
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14, backgroundColor: '#ffffff' }}>
      <Text style={{ fontSize: 18, fontWeight: '800', color: '#141414', textAlign: 'center' }}>
        {reloading ? 'Updating SolfaScores…' : missing ? 'SolfaScores has been updated' : 'This page couldn’t open'}
      </Text>
      {reloading ? null : (
        <>
          <Text style={{ fontSize: 15, color: '#5b5b5b', textAlign: 'center', maxWidth: 360 }}>
            {missing ? 'Reload to open the new version.' : 'Try again, or reload the app.'}
          </Text>
          {/* What went wrong, small, so a screenshot says it. */}
          {missing ? null : (
            <Text selectable style={{ fontSize: 11, color: '#8a8a8a', textAlign: 'center', maxWidth: 360 }} numberOfLines={3}>
              {String(error?.message ?? error).slice(0, 200)}
            </Text>
          )}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {missing ? null : (
              <Pressable onPress={() => void retry()} accessibilityRole="button" style={{ paddingVertical: 10, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: '#d9d9d9' }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#141414' }}>Try again</Text>
              </Pressable>
            )}
            {Platform.OS === 'web' ? (
              <Pressable onPress={() => window.location.reload()} accessibilityRole="button" style={{ paddingVertical: 10, paddingHorizontal: 18, borderRadius: 999, backgroundColor: brand.orange }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#ffffff' }}>Reload</Text>
              </Pressable>
            ) : null}
          </View>
        </>
      )}
    </View>
  );
}

export default function RootLayout() {
  // The app opens once the interface fonts are ready (the web page preloads them).
  const [loaded, error] = useFonts({
    Marcellus_400Regular,
    Figtree_500Medium,
    Figtree_700Bold,
    Figtree_800ExtraBold,
  });
  // The sol-fa font loads alongside without holding up the first screen: the
  // score is laid out in beat columns, so it lines up while the font arrives.
  useFonts({ JetBrainsMono_500Medium, JetBrainsMono_700Bold });

  // The opening animation covers the app until it finishes; its first frame
  // matches the still splash screen, which is hidden underneath it.
  const [opening, setOpening] = useState(true);
  const opened = useCallback(() => setOpening(false), []);

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  // On the web: the service worker that keeps SolfaScores on the phone, updates and "Install".
  useEffect(() => startPwa(), []);

  // While fonts load, show the same frame as the splash (and the web's first paint).
  // If a font fails, carry on with system fonts rather than a blank screen.
  if (!loaded && !error) {
    return (
      <View style={{ flex: 1, backgroundColor: brand.sunrise, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <BrandSunrise />
        {/* In a view of its own, so it sits over the gradient (on the web an svg alone is drawn under it). */}
        <View>
          <BrandTile size={MARK_WIDTH} />
        </View>
      </View>
    );
  }

  return (
    // Data saved on the phone is restored first, so the app opens with it even without a connection.
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <ThemeProvider>
        <SessionProvider>
          {/* The song playing, for the whole app: it keeps playing from screen to screen. */}
          <NowPlayingProvider>
            <KeepOffline />
            <Screens opening={opening} />
            {opening ? <AnimatedSplash onDone={opened} /> : null}
          </NowPlayingProvider>
        </SessionProvider>
      </ThemeProvider>
    </PersistQueryClientProvider>
  );
}

/** Every screen, on the page colour of the light or dark theme. */
function Screens({ opening }: { opening: boolean }) {
  const { scheme, colors } = useTheme();
  return (
    <>
      {/* Light icons on the red opening and in the dark theme; dark ones on the light pages. */}
      <StatusBar style={opening || scheme === 'dark' ? 'light' : 'dark'} />
      <View style={{ flex: 1, backgroundColor: colors.sand }}>
        <ConnectionBars />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.sand } }} />
      </View>
    </>
  );
}
