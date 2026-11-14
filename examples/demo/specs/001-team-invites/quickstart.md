# Quickstart: Team Invites

1. Start the stack and sign in as the workspace owner.

   ```bash
   docker compose up -d
   npm run dev
   ```

2. Open **Team → Invite**, enter an address you can read and choose the role "member".
3. Open the link from the email in a private window and sign up. The new account appears in the team list.
4. Send a second invite, then **Revoke** it. Its link now shows "This invite is no longer valid".

Expected: steps 2–4 complete without touching the database by hand.
