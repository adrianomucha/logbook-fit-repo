'use client';

import { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Camera,
  KeyRound,
  Loader2,
  SlidersHorizontal,
  Trash2,
  UserMinus,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useSWRConfig } from 'swr';
import { NotificationPreferenceTile } from '@/components/notifications/NotificationPreferenceTile';
import { ConfirmationModal } from '@/components/coach/ConfirmationModal';
import { DeleteAccountDialog } from '@/components/account/DeleteAccountDialog';
import { PasswordRules } from '@/components/auth/PasswordRules';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { FormError } from '@/components/ui/form-error';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { apiFetch, ApiError } from '@/lib/api-client';
import { avatarColor } from '@/lib/avatar-colors';
import { passwordSchema, BIO_MAX_LENGTH } from '@/lib/validations/schemas';
import {
  WEIGHT_UNITS,
  WEIGHT_UNIT_SETTING,
  weightUnitLabel,
  type WeightUnit,
} from '@logbook/shared/weight-units';
import { LEAVE_COACH_COPY } from '@logbook/shared/leave-coach';
import { UNREAD_MESSAGES_KEY } from '@/hooks/api/useUnreadMessages';
import {
  SETTINGS_FIELD_COPY,
  SETTINGS_SECTION_COPY,
  SETTINGS_SECTIONS as SHARED_SECTIONS,
  type SettingsRole,
  type SettingsSectionId,
} from '@logbook/shared/settings-sections';
import { cn } from '@/lib/utils';

/**
 * The settings panes, shared between the coach page (/coach/settings) and
 * the client page (/client/settings). Each pane takes the role as a variant:
 * the API endpoints underneath are role-agnostic, so the differences are
 * copy and which fields exist (bio and the invite preview are coach-only).
 * The page shells own the chrome — nav, rail and card surface. Which tabs
 * exist and what they say lives in @logbook/shared/settings-sections, so the
 * native screen matches.
 */

export { resolveSettingsSection, type SettingsSectionId } from '@logbook/shared/settings-sections';

const SECTION_ICONS: Record<SettingsSectionId, LucideIcon> = {
  profile: UserRound,
  preferences: SlidersHorizontal,
  account: KeyRound,
};

export const SETTINGS_SECTIONS = SHARED_SECTIONS.map((section) => ({
  ...section,
  icon: SECTION_ICONS[section.id],
}));

export const settingsCardClass =
  'bg-card rounded-xl p-4 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.03),0_0_0_1px_rgba(0,0,0,0.04)]';

const inputClass =
  'h-11 rounded-lg border-border/60 bg-secondary/50 px-3.5 transition-colors focus-visible:bg-background';

/** Uppercase tracked mono label — the product's data voice */
function FieldLabel({ htmlFor, children }: { htmlFor?: string; children: React.ReactNode }) {
  return (
    <label
      htmlFor={htmlFor}
      className="block font-mono text-[10px] uppercase tracking-[0.14em] font-medium text-muted-foreground antialiased"
    >
      {children}
    </label>
  );
}

/** Muted helper line under a field. */
function FieldHint({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-muted-foreground leading-relaxed">{children}</p>;
}

/** Pane heading: bold title + one muted sentence, over a hairline. */
function SectionHeader({ section, role }: { section: SettingsSectionId; role: SettingsRole }) {
  const { title, description: descriptions } = SETTINGS_SECTION_COPY[section];
  const description = descriptions[role];
  return (
    <div className="mb-5">
      <h2 className="text-lg font-bold tracking-tight antialiased">{title}</h2>
      <p className="text-sm text-muted-foreground mt-0.5">{description}</p>
      <div className="h-px bg-border mt-4" aria-hidden="true" />
    </div>
  );
}

/**
 * Profile pane: photo + name for everyone; coaches also edit the bio and see
 * a live preview of the invite signup hero — the one place a prospective
 * client reads it before they commit.
 */
export function ProfileSection({ role }: { role: SettingsRole }) {
  const { user, refresh } = useCurrentUser();
  const isCoach = role === 'coach';
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isSeeded, setIsSeeded] = useState(false);
  const [isPhotoBusy, setIsPhotoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const avatarUrl = user?.avatarUrl ?? null;

  // Seed the form once the profile arrives; never clobber in-progress edits
  // on background revalidation.
  useEffect(() => {
    if (user && !isSeeded) {
      setName(user.name ?? '');
      setBio(user.coachProfile?.bio ?? '');
      setIsSeeded(true);
    }
  }, [user, isSeeded]);

  const savedName = user?.name ?? '';
  const savedBio = user?.coachProfile?.bio ?? '';
  const isDirty =
    name.trim() !== savedName || (isCoach && bio.trim() !== savedBio);
  const previewName = name.trim() || 'Your coach';

  const handlePhotoFile = async (file: File | undefined) => {
    if (!file || isPhotoBusy) return;
    if (file.size > 4 * 1024 * 1024) {
      toast.error('Choose an image under 4MB');
      return;
    }
    setIsPhotoBusy(true);
    try {
      // Raw bytes, not JSON — the server sniffs the real type from them
      const res = await fetch('/api/account/avatar', {
        method: 'PUT',
        body: file,
        cache: 'no-store',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || 'Upload failed');
      }
      await refresh();
      toast.success('Photo updated');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Couldn’t upload the photo.');
    } finally {
      setIsPhotoBusy(false);
    }
  };

  const handlePhotoRemove = async () => {
    if (isPhotoBusy) return;
    setIsPhotoBusy(true);
    try {
      await apiFetch('/api/account/avatar', { method: 'DELETE' });
      await refresh();
      toast.success('Photo removed');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Couldn’t remove the photo.');
    } finally {
      setIsPhotoBusy(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error('Name is required');
      return;
    }
    setIsSaving(true);
    try {
      await apiFetch('/api/account/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name: name.trim(),
          ...(isCoach ? { bio: bio.trim() } : {}),
        }),
      });
      await refresh();
      toast.success('Profile saved');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Couldn’t save your profile.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div>
      <SectionHeader section="profile" role={role} />

      <div className="space-y-5">
        <div className="space-y-2">
          <FieldLabel htmlFor="settings-name">Photo &amp; name</FieldLabel>
          <div className="flex items-center gap-3">
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={isPhotoBusy}
                aria-label={avatarUrl ? 'Change profile photo' : 'Add profile photo'}
                className="block w-11 h-11 rounded-full overflow-hidden touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.96] transition-transform duration-150"
              >
                {avatarUrl ? (
                  // Storage URLs are remote; next/image would need a
                  // remotePatterns allowlist (same call as SignupClient)
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <span
                    className={cn(
                      'w-full h-full flex items-center justify-center select-none text-base font-bold',
                      avatarColor(name.trim() || savedName || 'You')
                    )}
                  >
                    {(name.trim() || savedName || 'Y').charAt(0).toUpperCase()}
                  </span>
                )}
                {isPhotoBusy && (
                  <span className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70">
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  </span>
                )}
              </button>
              <span
                className="absolute -bottom-0.5 -end-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-foreground text-background ring-2 ring-card pointer-events-none"
                aria-hidden="true"
              >
                <Camera className="h-2.5 w-2.5" />
              </span>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  void handlePhotoFile(e.target.files?.[0]);
                  // Same file picked twice still fires onChange
                  e.target.value = '';
                }}
              />
            </div>
            <Input
              id="settings-name"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              maxLength={100}
              className={inputClass}
            />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <FieldHint>JPG, PNG, or WebP, up to 4MB.</FieldHint>
            {avatarUrl && (
              <button
                type="button"
                onClick={() => void handlePhotoRemove()}
                disabled={isPhotoBusy}
                className="shrink-0 text-xs text-muted-foreground hover:text-foreground transition-colors touch-manipulation tap-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm disabled:opacity-50"
              >
                Remove photo
              </button>
            )}
          </div>
        </div>

        {isCoach && (
          <>
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <FieldLabel htmlFor="settings-bio">Bio</FieldLabel>
                {bio.length > 0 && (
                  <span
                    className={cn(
                      'font-mono text-[10px] tracking-[0.08em] tabular-nums',
                      bio.length >= BIO_MAX_LENGTH
                        ? 'text-destructive-text'
                        : 'text-muted-foreground'
                    )}
                  >
                    {bio.length}/{BIO_MAX_LENGTH}
                  </span>
                )}
              </div>
              <Textarea
                id="settings-bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="A line or two about how you coach"
                maxLength={BIO_MAX_LENGTH}
                rows={3}
                className="rounded-lg border-border/60 bg-secondary/50 px-3.5 transition-colors focus-visible:bg-background resize-none"
              />
              <FieldHint>New clients read this on the invite signup page.</FieldHint>
            </div>

            {/* Mirrors the invite signup hero, so "save" is never a leap of faith */}
            <div className="ps-3.5 border-s-2 border-brand">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground mb-1">
                What an invited client sees
              </p>
              <div className="flex items-center gap-2">
                <div
                  className={cn(
                    'w-5 h-5 rounded-full overflow-hidden flex items-center justify-center shrink-0',
                    avatarUrl ? 'bg-muted' : avatarColor(previewName)
                  )}
                  aria-hidden="true"
                >
                  {avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[9px] font-bold uppercase">
                      {previewName.charAt(0)}
                    </span>
                  )}
                </div>
                <p className="text-base font-black uppercase tracking-tight antialiased">
                  {previewName} is expecting you
                </p>
              </div>
              {bio.trim() && (
                <p className="text-sm text-muted-foreground leading-relaxed mt-1">
                  {bio.trim()}
                </p>
              )}
            </div>
          </>
        )}

        <div className="flex justify-end pt-1">
          <Button
            onClick={handleSave}
            disabled={!isDirty || isSaving || !name.trim()}
          >
            {isSaving && <Loader2 className="w-3.5 h-3.5 me-1.5 animate-spin" />}
            Save profile
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * kg / lb segmented switch. Saves on tap — there's nothing to review before
 * committing a two-way choice — and paints the new unit optimistically.
 */
function WeightUnitField({ role }: { role: SettingsRole }) {
  const { user, weightUnit, refresh } = useCurrentUser();
  const [isSaving, setIsSaving] = useState(false);

  const handleChange = async (next: WeightUnit) => {
    if (!user || next === weightUnit || isSaving) return;
    setIsSaving(true);
    try {
      await refresh(
        async () => {
          await apiFetch('/api/account/weight-unit', {
            method: 'PUT',
            body: JSON.stringify({ weightUnit: next }),
          });
          return { ...user, weightUnit: next };
        },
        { optimisticData: { ...user, weightUnit: next }, rollbackOnError: true }
      );
      toast.success(WEIGHT_UNIT_SETTING.saved(next));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Couldn’t change the unit.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="py-3.5 space-y-2">
      <FieldLabel>{WEIGHT_UNIT_SETTING.label}</FieldLabel>
      <div
        role="group"
        aria-label={WEIGHT_UNIT_SETTING.label}
        className="flex h-10 w-40 rounded-xl bg-muted/60 p-1 gap-1"
      >
        {WEIGHT_UNITS.map((unit) => {
          const isActive = weightUnit === unit;
          return (
            <button
              key={unit}
              type="button"
              aria-pressed={isActive}
              disabled={isSaving}
              onClick={() => void handleChange(unit)}
              className={cn(
                'flex-1 rounded-lg font-mono text-[11px] uppercase tracking-[0.12em] font-medium transition-[color,background-color,border-color,transform] duration-150 ease-out-strong active:scale-[0.97] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isActive
                  ? 'bg-card text-foreground border border-border/70'
                  : 'text-muted-foreground hover:text-foreground active:text-foreground'
              )}
            >
              {weightUnitLabel(unit)}
            </button>
          );
        })}
      </div>
      <FieldHint>{WEIGHT_UNIT_SETTING.hint[role]}</FieldHint>
    </div>
  );
}

/** One read-only fact: mono label, the value, an optional hint. */
function FactRow({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  className?: string;
}) {
  return (
    <div className={cn('py-3.5', className)}>
      <dt>
        <FieldLabel>{label}</FieldLabel>
      </dt>
      <dd className="text-sm font-medium text-foreground mt-1 break-words">{value}</dd>
      {hint && (
        <dd className="mt-1">
          <FieldHint>{hint}</FieldHint>
        </dd>
      )}
    </div>
  );
}

/** How the app works for this person: alerts, weight unit, timezone. */
export function PreferencesSection({ role }: { role: SettingsRole }) {
  const { user } = useCurrentUser();

  return (
    <div>
      <SectionHeader section="preferences" role={role} />

      <NotificationPreferenceTile role={role} />

      <div className="mt-2">
        <WeightUnitField role={role} />
        <dl className="border-t border-border/60">
          <FactRow
            label={SETTINGS_FIELD_COPY.timezone.label}
            value={user?.timezone ?? 'UTC'}
            hint={SETTINGS_FIELD_COPY.timezone.hint[role]}
          />
        </dl>
      </div>
    </div>
  );
}

/**
 * Signed-in password change — current password proves it's really them.
 * Folded behind a button so the Account pane reads as facts first; opening
 * it drops the cursor straight into the current password.
 */
function PasswordField() {
  const copy = SETTINGS_FIELD_COPY.password;
  const [isOpen, setIsOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Which field the error belongs to — drives aria-invalid and focus, so the
  // fix happens where the mistake is. null = form-level (rate limit, 500).
  const [errorField, setErrorField] = useState<'current' | 'new' | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const currentRef = useRef<HTMLInputElement>(null);
  const newRef = useRef<HTMLInputElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  // Only hand focus back to the button after the form was open, not on mount
  const wasOpen = useRef(false);

  useEffect(() => {
    if (isOpen) {
      currentRef.current?.focus();
    } else if (wasOpen.current) {
      openRef.current?.focus();
    }
    wasOpen.current = isOpen;
  }, [isOpen]);

  const close = () => {
    setIsOpen(false);
    setCurrentPassword('');
    setNewPassword('');
    setError(null);
    setErrorField(null);
  };

  const failField = (field: 'current' | 'new' | null, message: string) => {
    setError(message);
    setErrorField(field);
    if (field === 'current') currentRef.current?.focus();
    if (field === 'new') newRef.current?.focus();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorField(null);

    const parsed = passwordSchema.safeParse(newPassword);
    if (!parsed.success) {
      failField('new', parsed.error.issues[0]?.message ?? 'Pick a stronger password.');
      return;
    }

    setIsSaving(true);
    try {
      await apiFetch('/api/account/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      close();
      toast.success(copy.saved);
    } catch (e) {
      // A 400 is the wrong current password; anything else (429, 500) is
      // the form's problem, not a field's
      failField(
        e instanceof ApiError && e.status === 400 ? 'current' : null,
        e instanceof Error ? e.message : 'Couldn’t change your password.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) {
    return (
      <div className="py-3.5 border-t border-border/60 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <FieldLabel>{copy.label}</FieldLabel>
          <p className="text-sm font-medium text-foreground mt-1 tracking-[0.2em]" aria-hidden="true">
            ••••••••
          </p>
        </div>
        <Button
          ref={openRef}
          variant="outline"
          size="sm"
          onClick={() => setIsOpen(true)}
          className="shrink-0"
        >
          {copy.open}
        </Button>
      </div>
    );
  }

  return (
    // Fades up as it opens: a one-line row just became a three-field form
    <form onSubmit={handleSubmit} className="animate-fade-in-up py-3.5 border-t border-border/60 space-y-4">
      <div className="space-y-1">
        <FieldLabel>{copy.open}</FieldLabel>
        <FieldHint>{copy.hint}</FieldHint>
      </div>

      <div className="space-y-2">
        <FieldLabel htmlFor="settings-current-password">Current password</FieldLabel>
        <Input
          ref={currentRef}
          id="settings-current-password"
          type="password"
          autoComplete="current-password"
          enterKeyHint="next"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          aria-invalid={errorField === 'current' || undefined}
          aria-describedby={errorField === 'current' ? 'settings-password-error' : undefined}
          className={inputClass}
          required
        />
      </div>

      <div className="space-y-2">
        <FieldLabel htmlFor="settings-new-password">New password</FieldLabel>
        <Input
          ref={newRef}
          id="settings-new-password"
          type="password"
          autoComplete="new-password"
          enterKeyHint="go"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="Make it a strong one"
          aria-invalid={errorField === 'new' || undefined}
          aria-describedby={errorField === 'new' ? 'settings-password-error' : undefined}
          className={inputClass}
          required
        />
        {newPassword.length > 0 && <PasswordRules password={newPassword} />}
      </div>

      {error && (
        <div id="settings-password-error">
          <FormError>{error}</FormError>
        </div>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button
          type="button"
          variant="ghost"
          onClick={close}
          disabled={isSaving}
        >
          {copy.cancel}
        </Button>
        <Button
          type="submit"
          disabled={isSaving || !currentPassword || !newPassword}
        >
          {isSaving && <Loader2 className="w-3.5 h-3.5 me-1.5 animate-spin" />}
          {copy.submit}
        </Button>
      </div>
    </form>
  );
}

/** How they sign in — email and password — and the one destructive action. */
export function AccountSection({ role }: { role: SettingsRole }) {
  const { user } = useCurrentUser();
  const isCoach = role === 'coach';
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  return (
    <div>
      <SectionHeader section="account" role={role} />

      <dl>
        <FactRow
          label={SETTINGS_FIELD_COPY.email.label}
          value={user?.email ?? '—'}
          hint={SETTINGS_FIELD_COPY.email.hint}
          className="pt-0"
        />
      </dl>

      <PasswordField />

      <dl className="border-t border-border/60">
        <FactRow
          label={SETTINGS_FIELD_COPY.memberSince.label}
          value={user?.createdAt ? format(new Date(user.createdAt), 'MMMM yyyy') : '—'}
        />
      </dl>

      {!isCoach && <CoachingRow />}

      {[SETTINGS_FIELD_COPY.help, SETTINGS_FIELD_COPY.legal].map((group) => (
      <div key={group.label} className="border-t border-border/60 py-3.5">
        <FieldLabel>{group.label}</FieldLabel>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
          {group.links.map((link) => (
            <a
              key={link.path}
              href={link.path}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 transition-colors hover:text-muted-foreground"
            >
              {link.label}
            </a>
          ))}
        </p>
      </div>
      ))}

      {/* The one destructive action, kept out of the account menu and behind
          its own dialog (type DELETE + password). The dark: overrides match
          FormError — dark-scope --destructive is a fill shade, unreadable
          as text on black. */}
      <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4 dark:border-red-400/30 dark:bg-red-500/10">
        <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] font-medium text-destructive antialiased dark:text-red-300">
          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
          Danger zone
        </p>
        <p className="text-xs text-muted-foreground leading-relaxed mt-1.5">
          {isCoach
            ? 'Deleting your account ends every client relationship, takes your plans and exercise library with it, and can’t be undone.'
            : 'Deleting your account removes your name and email everywhere. Your coach keeps their history under “Deleted account”. This can’t be undone.'}
        </p>
        <Button
          variant="outline"
          onClick={() => setIsDeleteOpen(true)}
          className="mt-3 border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive dark:border-red-400/30 dark:text-red-300 dark:hover:bg-red-500/10 dark:hover:text-red-300"
        >
          <Trash2 className="w-3.5 h-3.5 me-1.5" aria-hidden="true" />
          Delete account…
        </Button>
      </div>

      <DeleteAccountDialog
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        role={user?.role}
      />
    </div>
  );
}

/**
 * The client's coaching relationship and the way out of it. Here rather
 * than on the Progress tab, whose job is the client's training record.
 */
function CoachingRow() {
  const { coach } = useCurrentUser();
  const { mutate } = useSWRConfig();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  if (!coach) return null;

  const leave = async () => {
    try {
      await apiFetch('/api/client/coach', { method: 'DELETE' });
      setIsConfirmOpen(false);
      toast.success(LEAVE_COACH_COPY.done);
      // Refetch the profile — this row disappears and the app drops to the no-coach state.
      // The chat is closed too, so its unread badge must not linger.
      await Promise.all([mutate('/api/me'), mutate(UNREAD_MESSAGES_KEY)]);
    } catch {
      toast.error(`${LEAVE_COACH_COPY.failedTitle}. ${LEAVE_COACH_COPY.failed}`);
    }
  };

  return (
    <div className="py-3.5 border-t border-border/60 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <FieldLabel>{LEAVE_COACH_COPY.sectionLabel}</FieldLabel>
        <p className="text-sm font-medium text-foreground mt-1 truncate">
          {LEAVE_COACH_COPY.coachedBy(coach.user.name)}
        </p>
        <div className="mt-1">
          <FieldHint>{LEAVE_COACH_COPY.hint}</FieldHint>
        </div>
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setIsConfirmOpen(true)}
        className="shrink-0 text-muted-foreground hover:text-destructive-text"
      >
        <UserMinus className="w-3.5 h-3.5 me-1.5" aria-hidden="true" />
        {LEAVE_COACH_COPY.action}
      </Button>
      <ConfirmationModal
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={leave}
        title={LEAVE_COACH_COPY.title}
        message={LEAVE_COACH_COPY.message(coach.user.name)}
        warningMessage={LEAVE_COACH_COPY.warning}
        confirmLabel={LEAVE_COACH_COPY.confirm}
        confirmVariant="destructive"
        icon={UserMinus}
      />
    </div>
  );
}
