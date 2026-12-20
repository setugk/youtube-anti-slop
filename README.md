# YouTube Anti-slop

A YouTube app for LG TVs that puts a big yellow banner on AI-generated videos.

It's for people who can't easily tell AI videos from real ones, and for whoever looks after their TV.

It's a modified version of [youtube-webos](https://github.com/webosbrew/youtube-webos), which opens YouTube's own TV site and adds ad blocking and SponsorBlock.

## What it adds

- **AI banner.** When YouTube marks a video as made with AI, a banner covers the middle of the screen for the whole video.
- **Red button.** When YouTube misses one, press red twice to flag the channel. Its videos get the banner and disappear from Home, Up Next and search.
- **Yellow button.** When YouTube marks a video wrongly, press yellow twice to remove the banner from that video only.
- **Watch time.** After an hour of watching, the TV briefly shows the day's total.
- **Self-renewal.** LG deletes apps installed this way after 1000 hours unless the session is renewed. This one renews itself.

Press the green button for settings. Everything from youtube-webos is still there.

## What it doesn't do

**It doesn't detect AI.** It enlarges a label YouTube already provides and lets you flag the rest. Videos that YouTube hasn't labelled and you haven't flagged get no banner.

Nothing on the TV removes a flag. That's deliberate, so the viewer can't dismiss the warning. You can [undo a flag from a computer](AGENTS.md#removing-a-flag).

## Before you install

- You need an LG TV with webOS, a computer on the same network, and a free LG developer account.
- It replaces the official YouTube app, which you uninstall first.
- If the Developer Mode session ever runs out, the TV deletes the app and has no YouTube until you reinstall one.
- It has been tested only on webOS 5.

## Install it

**With an AI coding agent** such as Claude Code, Codex or Cursor, paste this:

> Install https://github.com/setugk/youtube-anti-slop on my LG TV. Clone it, read AGENTS.md, and follow the Install section step by step. Tell me when I need to do something on the TV.

**By hand**, follow the same steps in [AGENTS.md](AGENTS.md#install).

There's no ready-made download. Each build contains the LG session token for one TV, which is how the app renews itself. Build your own, and don't share the `.ipk` file.

## Credits and license

The base app is the work of the [youtube-webos](https://github.com/webosbrew/youtube-webos) contributors. This fork started from v0.5.3 in December 2026, and [its additions](AGENTS.md#working-on-the-code) are listed in AGENTS.md.

Licensed under [GPL-3.0](LICENSE), like the original. Not affiliated with YouTube, Google or LG.
