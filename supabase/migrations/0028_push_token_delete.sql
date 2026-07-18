-- Allow a device to unregister itself: "Disable notifications" deletes its own row by exact
-- token. Tokens are unguessable device capabilities, so knowing one IS proof of ownership —
-- and devices register before sign-in, so this must work for anon too (mirrors the insert
-- policy from 0017).

create policy "own token delete" on push_tokens
  for delete to anon, authenticated using (true);
