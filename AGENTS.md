# Guide for AI coding agents

This repo builds a YouTube app for LG TVs that puts a large banner on AI-generated videos. If your user asked you to install it, follow **Install** from top to bottom. If they want to change it, read **Working on the code**.

## Before you start

Tell the user these four things, and go on only if they agree:

1. The app replaces LG's YouTube app, which they must uninstall first.
2. It needs LG Developer Mode, which is free but requires an LG developer account.
3. A Developer Mode session lasts at most 1000 hours. If it runs out, **the TV deletes this app and has no YouTube** until someone reinstalls one. The app renews the session itself, but only if you save the token in step 5 before building.
4. It has been tested only on webOS 5. Other versions may work.

Rules while you work:

- **Never print, commit or upload the Developer Mode token.** The build contains it, so never share `dist/` or an `.ipk` either.
- Installing and launching interrupt whatever is on the TV. Ask whether anyone is watching first.
- Don't play test videos or flag channels on the user's YouTube account without asking. It changes their history and recommendations. Use "Watch as guest".

## Install

You need Git, Node.js 22 or newer, and a computer on the same network as the TV. These commands are for macOS and Linux. On Windows, use WSL or adapt the paths.

### 1. Get the code

```sh
git clone https://github.com/setugk/youtube-anti-slop.git
cd youtube-anti-slop
npm install --global pnpm@10.33.0
pnpm install
```

Use pnpm, not npm, for everything after that. If a global install isn't possible, run pnpm from **outside** the repo, because `npx` refuses to run inside it:

```sh
cd /tmp && npx -y pnpm@10.33.0 --dir /path/to/youtube-anti-slop install
```

### 2. Ask the user to prepare the TV

You can't do this part. Give the user these steps and wait:

1. Create an account at <https://webostv.developer.lge.com/login> with an **email and password**. The TV's Developer Mode app can't sign in with Google. If the site misbehaves, try Chrome.
2. On the TV, install **Developer Mode** from the LG Content Store, open it and sign in.
3. Turn on **Dev Mode Status**. The TV restarts.
4. Open Developer Mode again and turn on **Key Server**. Leave the app open.
5. Send you the **IP address** and the **passphrase** it shows. The passphrase is case-sensitive.
6. Uninstall the official YouTube app, and youtube-webos if installed. All three use the same app ID.

### 3. Pair with the TV

Replace `TV_IP` and `PASSPHRASE`:

```sh
./node_modules/.bin/ares-setup-device -a tv -i "username=prisoner" -i "host=TV_IP" -i "port=9922"
./node_modules/.bin/ares-novacom -d tv --getkey --passphrase PASSPHRASE
./node_modules/.bin/ares-setup-device -f tv
```

### 4. Check the connection

```sh
./node_modules/.bin/ares-install -d tv --list
```

This should list the TV's developer apps, or nothing, without an error. If it fails, see **Troubleshooting**.

### 5. Save the Developer Mode token

```sh
pnpm run save-token
```

It copies the token from the TV to `~/.youtube-anti-slop/devmode-token` without printing it. The build reads it from there. **Don't skip this step**: without the token, the app can't renew itself and the TV eventually deletes it.

### 6. Set the helper's name (optional)

On-screen messages can name the person who looks after the TV, such as "Maya flagged this channel". Ask the user whose name to use:

```sh
printf 'Maya' > ~/.youtube-anti-slop/helper-name
```

Without it, the banner says "This channel was flagged".

### 7. Build, install and launch

```sh
pnpm run build
pnpm run test:compat
pnpm run package
pnpm run deploy
pnpm run launch
```

### 8. Check that it works

Ask the user to:

1. Sign in to YouTube on the TV.
2. Press the **green** button. The settings screen should show "Anti-slop v" and the version. About 30 seconds after launch, reopening it should show "Developer Mode: 999 h left" or similar. "Renewal failing" or "not checked yet" after a minute means renewal isn't working: fix that before you finish.
3. Open a video YouTube labels "Made with AI". The banner should cover the middle of the screen.

Then explain the red button: on a video, press it once and again within 8 seconds to flag the channel. Its videos get the banner and disappear from lists loaded after that. The yellow button works the same way and removes the banner from that one video.

## Updating

```sh
git pull
pnpm install
pnpm run build && pnpm run test:compat && pnpm run package && pnpm run deploy && pnpm run launch
```

Installing over the old version keeps the YouTube sign-in and the flagged channels. If Developer Mode was turned off and on again, repeat steps 3 and 5 first, because the key and token may have changed.

## Removing a flag

The TV has no unflag button, so the viewer can't dismiss a warning. Do it from the computer:

```sh
./node_modules/.bin/ares-inspect -d tv youtube.leanback.v4
```

That command keeps running and prints a `localhost` port. In a second terminal, list the flagged channels:

```sh
node tools/tv-screen.mjs PORT eval "localStorage.getItem('yas-flagged-channels')"
```

Remove one by its channel ID:

```sh
node tools/tv-screen.mjs PORT eval "(() => { const f = JSON.parse(localStorage.getItem('yas-flagged-channels') || '{}'); delete f['CHANNEL_ID']; localStorage.setItem('yas-flagged-channels', JSON.stringify(f)); return Object.keys(f); })()"
```

Then close and reopen the app on the TV, because it keeps flags in memory.

## Going back to the normal YouTube app

Uninstall this app on the TV, or run `./node_modules/.bin/ares-install -d tv --remove youtube.leanback.v4`. Then install YouTube from the LG Content Store.

## Troubleshooting

| Problem                                 | Try                                                                                                                                                      |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Connection timed out"                  | The TV is off, its IP address changed, or Developer Mode is off. Update the address with `./node_modules/.bin/ares-setup-device -m tv -i "host=NEW_IP"`. |
| `--getkey` fails                        | Key Server is off, or the Developer Mode app isn't open on the TV.                                                                                       |
| Authentication fails                    | The passphrase is wrong. It's case-sensitive. Repeat step 3's `--getkey` command.                                                                        |
| `save-token` finds no token             | Check that step 4 works and Dev Mode Status is on.                                                                                                       |
| The app vanished from the TV            | The Developer Mode session ran out. Turn Developer Mode back on, then repeat steps 3 to 7.                                                               |
| No banner on a video that looks like AI | YouTube hasn't labelled it. The app doesn't detect AI itself. Flag the channel with the red button.                                                      |

## Working on the code

The app opens YouTube's TV site and injects `src/userScript.ts`, which wraps `JSON.parse` to read and change YouTube's responses before they're drawn.

- `src/ai-label.ts`: reads YouTube's AI label, shows the banner, handles the red and yellow buttons and hides flagged channels.
- `src/watch-time.ts`: daily watch time.
- `src/devmode-renew.ts`: renews the Developer Mode session.
- `tools/tv-screen.mjs`: runs JavaScript, takes screenshots and presses keys on the TV.
- Everything else comes from [youtube-webos](https://github.com/webosbrew/youtube-webos).

Conventions:

- Match YouTube's AI label by its icon (`INFO`), never by its text, which is translated.
- Collaboration videos have no channel link. The uploader's ID is in the Subscribe button.
- webOS 5 runs Chromium 68. Avoid newer features such as flex `gap`, and run `pnpm run test:compat` on every build.
- Run `pnpm run lint:all` before committing, and bump `version` in `package.json` on every build.
- The TV opens on the last account used. After testing as a guest, switch back to the user's account.
