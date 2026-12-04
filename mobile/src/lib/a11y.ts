import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Say a status or error out loud to VoiceOver when it appears or changes.
 *
 * iOS has no live regions: `accessibilityLiveRegion` is Android-only and an
 * `alert` role is not read when it mounts, so without this a VoiceOver user
 * never hears that sign-in failed or that a setting saved. Android already
 * reads those through its live regions, so this stays iOS-only rather than
 * have TalkBack say everything twice.
 */
export function useAnnounce(message: string | null | undefined) {
  useEffect(() => {
    if (Platform.OS === 'ios' && message) AccessibilityInfo.announceForAccessibility(message);
  }, [message]);
}
