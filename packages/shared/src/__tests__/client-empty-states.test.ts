import { describe, expect, it } from 'vitest';
import { NO_COACH_COPY, coachGoneReason, noCoachBody } from '../client-empty-states';

describe('coachGoneReason', () => {
  it('has nothing to explain with a coach, or without ever having had one', () => {
    expect(coachGoneReason(null)).toBeNull();
    expect(coachGoneReason({ status: 'ACTIVE', endedBy: null, coachDeleted: false })).toBeNull();
  });

  it('says the coach closed their account, however the relationship ended', () => {
    expect(coachGoneReason({ status: 'INACTIVE', endedBy: 'COACH', coachDeleted: true })).toBe('COACH_DELETED');
    expect(coachGoneReason({ status: 'INACTIVE', endedBy: 'CLIENT', coachDeleted: true })).toBe('COACH_DELETED');
  });

  it('says the coach ended it, and gives no reason to a client who left', () => {
    expect(coachGoneReason({ status: 'INACTIVE', endedBy: 'COACH', coachDeleted: false })).toBe('COACH_ENDED');
    expect(coachGoneReason({ status: 'INACTIVE', endedBy: 'CLIENT', coachDeleted: false })).toBeNull();
  });
});

describe('noCoachBody', () => {
  it('gives the reason, then the way to a new coach', () => {
    expect(noCoachBody('COACH_DELETED')).toMatch(/^Your coach closed their Logbook\.fit account.*invite link/);
    expect(noCoachBody('COACH_ENDED')).toMatch(/^Your coach ended your coaching.*invite link/);
  });

  it('is the plain no-coach line without one', () => {
    expect(noCoachBody(null)).toBe(NO_COACH_COPY.body);
  });
});
