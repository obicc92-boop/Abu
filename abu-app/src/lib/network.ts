/**
 * Phones' own app: whether there's a connection, and whether it's Wi-Fi (expo-network), so the "Offline" bar shows,
 * saved data is used without waiting, and sheets are kept on Wi-Fi only with the data saver. A browser tells
 * TanStack Query itself (network.web.ts).
 */
import { onlineManager } from '@tanstack/react-query';
import * as Network from 'expo-network';

let kind: 'wifi' | 'cellular' | 'unknown' = 'unknown';

/** Wi-Fi, mobile data, or not known, as last heard. */
export const networkKind = () => kind;

function read(s: Network.NetworkState): boolean {
  kind =
    s.type === Network.NetworkStateType.WIFI || s.type === Network.NetworkStateType.ETHERNET ? 'wifi' : s.type === Network.NetworkStateType.CELLULAR ? 'cellular' : 'unknown';
  // Connected, and the internet reachable (unknown counts as yes: Android can take a moment to tell).
  return s.isConnected !== false && s.isInternetReachable !== false;
}

/** Tells TanStack Query when the phone goes offline or comes back. */
export function followConnection(): void {
  onlineManager.setEventListener((setOnline) => {
    void Network.getNetworkStateAsync()
      .then((s) => setOnline(read(s)))
      .catch(() => {});
    const sub = Network.addNetworkStateListener((s) => setOnline(read(s)));
    return () => sub.remove();
  });
}
