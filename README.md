# Tablero

Backgammon for family and friends, on a computer or a phone.
React and TypeScript on GitHub Pages, with Supabase for accounts, games, scores and live updates.

## Set it up

### 1. Supabase
1. Create a new project at supabase.com.
2. Open **SQL Editor**, paste all of `supabase/schema.sql` and press **Run**. If it warns about changes that remove things, that is expected: the file replaces its own rules so it can be run again.
3. Open **Authentication > Sign In / Providers > Email** and turn off **Confirm email**. Supabase's built-in email only reaches your own team, so your family would never get the message.
4. Copy the project URL and the **publishable** key from **Project Settings** (Data API and API Keys) into `src/config.ts`. The publishable key is safe to share. Never use the secret key.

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
| `src/OnlineGame.tsx`, `src/Lobby.tsx` | Online play, invitations and scores |
| `src/Groups.tsx`, `src/Share.tsx` | Groups, invite links and WhatsApp sharing |
| `src/styles.css` | Colours and layout. The palette is at the top |
| `src/i18n.ts` | Every word, in English and Spanish |
| `supabase/schema.sql` | Accounts, games and scores. Rolls the dice and checks every move |

## Good to know

- Every move is saved. A game nobody touches for 7 days ends with no score. To change that, edit `close_idle_games` in `supabase/schema.sql` and run the file again.
- To start, each player rolls one die. A tie is rolled again. The higher one goes first and either plays those two dice or rolls both again.
- Players see only the people, games and scores of the groups they are in. Whoever creates a group owns it, and can reset its scores, remove players and replace the invite link.
- Scoring: 1 point for a win, 2 for a gammon, 3 for a backgammon. There is no doubling cube.
- On the free plan, Supabase pauses a project after about a week without use. Open the Supabase dashboard and restore it; nothing is lost.
- Someone forgot their password? In the SQL Editor:

      update auth.users set encrypted_password = extensions.crypt('new-password', extensions.gen_salt('bf'))
      where email = 'person@example.com';

- Anyone with the address can create an account. Once everyone is in, turn off new sign-ups under **Authentication > Sign In / Providers**.
