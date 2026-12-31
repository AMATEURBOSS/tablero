# Tablero

Backgammon for family and friends, on a computer or a phone.
React and TypeScript on GitHub Pages, with Supabase for accounts, games, scores and live updates.

## Set it up

### 1. Supabase
1. Create a new project at supabase.com.
2. Open **SQL Editor**, paste all of `supabase/schema.sql` and press **Run**. Then do the same with `supabase/extras.sql`. Always run both, in that order. If it warns about changes that remove things, that is expected: the file replaces its own rules so it can be run again.
3. Open **Authentication > Sign In / Providers > Email** and turn off **Confirm email**. Supabase's built-in email only reaches your own team, so your family would never get the message.
4. Copy the project URL and the **publishable** key from **Project Settings** (Data API and API Keys) into `src/config.ts`. The publishable key is safe to share. Never use the secret key.

### Notifications

1. In **Database > Extensions**, turn on `pg_net`.
2. Deploy the function: `npx supabase functions deploy notify --no-verify-jwt --project-ref YOUR-PROJECT`. It needs no secrets: it makes its own signing keys the first time it runs. Set `SITE` in `supabase/functions/notify/index.ts` to your game's address.
3. In the SQL Editor: `update public.push_config set function_url = 'https://YOUR-PROJECT.supabase.co/functions/v1/notify';`
4. Open that address once in a browser so the keys get made.

### Password reset by email

Supabase's own email only reaches your team, so this needs an account that can send mail. A Gmail account works:

1. Turn on 2-Step Verification for it, then create an app password at myaccount.google.com/apppasswords.
2. In Supabase, open **Authentication > Emails > SMTP Settings** and turn on custom SMTP: host `smtp.gmail.com`, port `465`, your Gmail address as username and sender, the app password as password.
3. In **Authentication > URL Configuration**, set **Site URL** to your game's address.
4. Set `EMAIL_RESET` to `true` in `src/config.ts` and push.

### 2. GitHub
1. Create a **public** repository named `tablero`, with no README. GitHub Pages is free for public repositories.
2. In its **Settings > Pages**, set **Source** to **GitHub Actions**.
3. In this folder, run:

       git remote add origin https://github.com/YOUR-USERNAME/tablero.git
       git push -u origin main

The game appears at `https://YOUR-USERNAME.github.io/tablero/` a minute or two later. Every push updates it.

## Work on it

    npm install
    npm run dev      # opens on this computer, and on your phone over the same Wi-Fi
    npm test         # rules, and full games against the real database file

| File | What it does |
|---|---|
| `src/engine.ts` | The rules of backgammon |
| `src/Board.tsx` | Draws the board and handles taps and drags |
| `src/Match.tsx` | One match: turns, undo, move list |
| `src/computer.ts`, `src/flow.ts`, `src/LocalGame.tsx` | The computer opponent and games on one device |
| `src/push.ts`, `public/sw.js`, `supabase/functions/notify` | Your-turn notifications |
| `src/OnlineGame.tsx`, `src/Lobby.tsx` | Online play, invitations and scores |
| `src/Groups.tsx`, `src/Share.tsx` | Groups, invite links and WhatsApp sharing |
| `src/styles.css` | Colours and layout. The palette is at the top |
| `src/sounds` | Funny sounds. Drop a file in a folder to add one, see the README there |
| `src/i18n.ts` | Every word, in English and Spanish |
| `supabase/schema.sql` | Accounts, groups, games and scores. Rolls the dice and checks every move |
| `supabase/extras.sql` | Matches, doubling, timer, chat, records, seasons, notifications |

## Good to know

- Every move is saved. A game nobody touches for 7 days ends with no score. To change that, edit `close_idle_games` in `supabase/schema.sql` and run the file again.
- To start, each player rolls one die. A tie is rolled again. The higher one goes first and either plays those two dice or rolls both again.
- Players see only the people, games and scores of the groups they are in. Whoever creates a group owns it, and can reset its scores, remove players and replace the invite link.
- With a turn timer, a turn that runs out is played automatically, and three in a row lose the game. This happens when either player has the game open.
- Scoring: 1 point for a win, 2 for a gammon, 3 for a backgammon. The doubling cube, when it is on, multiplies that. Whoever accepts a double owns the cube and is the only one who can double next, up to 64. A house rule lets either player double.
- On the free plan, Supabase pauses a project after about a week without use. Open the Supabase dashboard and restore it; nothing is lost.
- Someone forgot their password? In the SQL Editor:

      update auth.users set encrypted_password = extensions.crypt('new-password', extensions.gen_salt('bf'))
      where email = 'person@example.com';

- Anyone with the address can create an account. Once everyone is in, turn off new sign-ups under **Authentication > Sign In / Providers**.
