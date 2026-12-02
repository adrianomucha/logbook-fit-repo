-- A setup call's outcome, marked by the admin after its time has passed.
-- Additive: existing rows and already-deployed code are unaffected (nothing
-- writes these values until the new admin route is live).
ALTER TYPE "SetupCallStatus" ADD VALUE 'COMPLETED';
ALTER TYPE "SetupCallStatus" ADD VALUE 'NO_SHOW';
