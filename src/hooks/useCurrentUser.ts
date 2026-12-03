'use client';

import { useSession } from 'next-auth/react';
import useSWR from 'swr';
import { normalizeWeightUnit, type WeightUnit } from '@logbook/shared/weight-units';
import type { CoachGoneReason } from '@logbook/shared/client-empty-states';

interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: 'COACH' | 'CLIENT';
  avatarUrl: string | null;
  timezone: string;
  weightUnit: WeightUnit;
  createdAt: string;
  coachProfile: { id: string; bio: string } | null;
  clientProfile: {
    id: string;
    activePlanId: string | null;
    planStartDate: string | null;
    /** Why the last coach is gone, when it was the coach's doing */
    coachGone?: CoachGoneReason | null;
    coachRelationship?: {
      status: string;
      coach: {
        id: string;
        user: { id: string; name: string | null; avatarUrl: string | null };
      };
    } | null;
  } | null;
  isAdmin: boolean;
  /** Has signed in from the native app at least once */
  hasNativeApp: boolean;
  linkedAccount: { role: 'COACH' | 'CLIENT'; name: string } | null;
}

export function useCurrentUser() {
  const { data: session, status } = useSession();
  const { data: user, error, isLoading: isLoadingProfile, mutate } = useSWR<UserProfile>(
    status === 'authenticated' ? '/api/me' : null
  );

  return {
    isLoading: status === 'loading' || (status === 'authenticated' && isLoadingProfile),
    isAuthenticated: status === 'authenticated',
    session,
    user: user ?? null,
    role: (session?.user as { role?: string })?.role as 'COACH' | 'CLIENT' | undefined,
    coachProfileId: user?.coachProfile?.id ?? null,
    clientProfileId: user?.clientProfile?.id ?? null,
    /** The client's coach (only available for CLIENT role) */
    coach: user?.clientProfile?.coachRelationship?.coach ?? null,
    /** Why a client's last coach is gone, when it was the coach's doing */
    coachGone: user?.clientProfile?.coachGone ?? null,
    /** On the ADMIN_EMAILS allowlist: shows the nav's Admin entry point */
    isAdmin: user?.isAdmin ?? false,
    /** Has signed in from the native app at least once */
    hasNativeApp: user?.hasNativeApp ?? false,
    /** kg or lb: how this person reads and types weights (stored as lb) */
    weightUnit: normalizeWeightUnit(user?.weightUnit),
    /** This person's paired account, if one is linked and switchable */
    linkedAccount: user?.linkedAccount ?? null,
    /** Revalidate /api/me: call after mutating profile data */
    refresh: mutate,
    error,
  };
}
