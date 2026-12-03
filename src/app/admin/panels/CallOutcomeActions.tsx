'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2, UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Outcome = 'COMPLETED' | 'NO_SHOW';

/**
 * "How did it go?" on a past setup call in the admin's setup-calls view.
 * Completed marks it straight away; No-show asks whether to also email the
 * coach a link to book another time. On success the page re-renders and the
 * call leaves the list (it's no longer waiting for an outcome).
 */
export function CallOutcomeActions({ id }: { id: string }) {
  const router = useRouter();
  const [confirmingNoShow, setConfirmingNoShow] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mark = async (outcome: Outcome, email = false) => {
    const key = `${outcome}:${email}`;
    setBusy(key);
    setError(null);
    try {
      const res = await fetch(`/api/admin/waitlist/${id}/call`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outcome, email }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? 'That didn’t save. Try again.');
        return;
      }
      if (email && data?.emailed === false) {
        // Saved, but the coach didn't get the link: say so before the row goes
        setError('Marked, but the rebooking email didn’t send.');
        setTimeout(() => router.refresh(), 2500);
        return;
      }
      router.refresh();
    } catch {
      setError('That didn’t save. Try again.');
    } finally {
      setBusy(null);
    }
  };

  const spinner = (key: string) =>
    busy === key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null;

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      {confirmingNoShow ? (
        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          <p className="text-xs text-muted-foreground">Email them a link to rebook?</p>
          <div className="flex flex-wrap gap-1.5 sm:justify-end">
            <Button size="sm" className="h-8 gap-1.5" disabled={!!busy} onClick={() => mark('NO_SHOW', true)}>
              {spinner('NO_SHOW:true')}
              Mark and email
            </Button>
            <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={!!busy} onClick={() => mark('NO_SHOW')}>
              {spinner('NO_SHOW:false')}
              Mark only
            </Button>
            <Button size="sm" variant="ghost" className="h-8" disabled={!!busy} onClick={() => setConfirmingNoShow(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5 sm:justify-end">
          <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={!!busy} onClick={() => mark('COMPLETED')}>
            {spinner('COMPLETED:false') ?? <Check className="h-3.5 w-3.5" />}
            Completed
          </Button>
          <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={!!busy} onClick={() => setConfirmingNoShow(true)}>
            <UserX className="h-3.5 w-3.5" />
            No-show
          </Button>
        </div>
      )}
      {error && <p className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}
