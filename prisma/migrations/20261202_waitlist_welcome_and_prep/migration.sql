-- The welcome email moves from the moment of signup to the end of the
-- confirmation card, and booked coaches who haven't signed up get a reminder
-- before their call. Both are recorded so each goes out once.
ALTER TABLE "waitlist_entries"
  ADD COLUMN "callPrepSentAt" TIMESTAMP(3),
  ADD COLUMN "welcomeSentAt" TIMESTAMP(3);

-- Everyone already on the list got their welcome when they signed up.
UPDATE "waitlist_entries" SET "welcomeSentAt" = "createdAt";
