# Psyche Map

Psyche Map draws your dreams around the Self. Write down a dream or a session of active imagination, and the figures in it take their place on the map. After a few months you can see who keeps coming back, who has gone quiet, and who has moved closer to the center.

It runs on your own computer and keeps everything in plain text files, so the same notes open in Obsidian or any other editor. The app counts and draws. What any of it means is yours to work out.

![A made-up dreamer's map in the Aura look: eight archetypes around the Self on five bands of color, with figures such as The Ferryman and The Otter beside them](docs/map.webp)

## What it does

- **Puts the Self at the center.** Eight archetypes stand around it, and your figures and patterns gather beside them. The more dreams behind something, the bigger it gets.
- **Takes in what you've already written.** Add one dream or one session, or paste a whole journal and check the list before anything is saved.
- **Recognizes who's in a dream.** Names and words you've used before show up under the text while you write. A new name goes on the map as a candidate until you give it a page.
- **Finds the words that come back.** A staircase, a dog, somebody's car: the app lists what turns up in several dreams and still has no page.
- **Lets you place things yourself.** Drag a figure to where it feels now. Every move is saved with its date, and Reset brings the default layout back.
- **Goes back in time.** A slider shows who had turned up by any month. Your earlier layouts stay in a list, including the one you had before a reset.

## Bearings

Click the Self, or press **Bearings**, for a short account of where things stand: who is closest to the center, what has moved since you first placed it, who has been around lately, who hasn't been seen for a while, and who still has no page. All of it is counted from your own notes and placements.

![The Depth view with the Bearings panel open. The Woman in the Grey Coat has moved closer, from ring 2 to ring 4, since October 2025](docs/bearings.webp)

The chart next to it is the Depth view. In Jung's psychology the Self is the center of the psyche and also the whole of it, including the parts you haven't met yet. The five rings run from there out to the everyday you:

| Ring | What tends to come from it |
| --- | --- |
| 5, the center | The Self, images of the whole |
| 4 | Guides, guardians, the inner other |
| 3 | Shadow and strong complexes |
| 2 | Personal unconscious: family, memory, habit |
| 1, the edge | Ego and persona, the daytime you |

A ring says where an image seems to come from. No ring is better than another, and nobody has to reach the middle.

## Look around first

You need [Node.js](https://nodejs.org) 22 or newer. Download this project, open a terminal in its folder, and run:

```bash
npm install
npm run demo
```

Then open `http://127.0.0.1:4641`. The dreamer in the demo is invented: 40 dreams, 4 sessions and a ferryman who won't explain the timetable. Drag, add and reset as much as you like, because it starts fresh every time.

## Start your own map

```bash
npm run new
npm start
```

The first command makes a folder called `Psyche Atlas` in your Documents, with a page for each archetype. The second serves the map at `http://127.0.0.1:4640`. Press **Add** and write down a dream.

To keep the folder somewhere else, for example inside an Obsidian vault, say where: `npm run new -- "~/Notes/Psyche Atlas"`. Notes that are already there are left alone.

![The Add panel in the Chalk look. The app has found The Otter and Water and Crossings in the text of a new dream](docs/add.webp)

**Bringing in a journal.** Press **Add**, then **Whole journal**, and paste. An entry starts at a line that opens with its full date, such as `2026-03-14`, `14 March 2026` or `March 14, 2026`. A weekday in front is fine, and a title or the dream itself can follow on the same line. The month can be in English, in most other European languages, and usually in whatever language your browser is set to. Anything above the first date stays in the box. You see the list first and can untick what you'd rather leave out. The app doesn't guess at dates like `03/04/2026`, which mean March 4 in one country and April 3 in another.

**Bringing in files.** If you already keep each dream in its own Markdown file, copy the files into the `Dreams` folder. The date can be in the file name, as in `2026-03-14 Low Tide.md`.

**Giving someone a page.** When a name turns up again, click it on the map and press **Give this a page**. Choose an archetype and a ring, and list a few words to look for, such as *clerk, ticket office*. Every dream with one of those words is linked to the page, the old ones and the ones still to come.

## Before you try active imagination

Active imagination is Jung's practice of meeting an image while you're awake, letting it act, and answering it. It can stir up more than a dream does. Do it rested and keep it short. Write it down, then do something ordinary: cook, go for a walk, call somebody.

Leave it alone for a while if you're sleeping badly, if images come when you haven't invited them, or if a figure starts giving you orders. Those are good reasons to talk to a therapist or a doctor. This app is a notebook with a map in it, and it can't look after you.

## Five looks

![One map cut into five sectors around the Self, each in a different look](docs/looks.webp)

Clockwise from the left: Paper is plain ink on cream. Aura tints the five depths like an old hand-colored plate. Weather draws isobars that close in around whoever has the most dreams. Chalk leaves dust along the threads. Ripples adds a ring for every dream. The five round buttons at the top right switch between them.

## The notes

Everything is a Markdown file. You can write in your own editor instead of the app, and the open map updates when you save.

| Folder | What goes in it | Settings at the top of a note |
| --- | --- | --- |
| `Dreams` | One note per dream | `date`, `lucid`, `figures`, `patterns`, `fields` |
| `Active Imagination` | One note per session | `date`, `figures`, `patterns`, `fields` |
| `Figures` | People, animals, voices | `archetype`, `depth`, `field`, `aliases`, `words` |
| `Patterns` | What keeps happening, like being followed home | the same as for figures |
| `Fields` | Places and themes: water, houses, keys | `order`, `words` |
| `Archetypes` | The circles around the Self | `order`, `color` (1 to 8), `depth` |

```markdown
---
date: 2026-10-04
figures: [The Lighthouse Keeper]
fields: [Water and Crossings]
---
# Low Tide

At low tide you can walk to the lighthouse. Nobody had told me.
```

Every setting is optional, and the names in them can be `[[links]]`. `date` can be a month (`2026-10`) or a year (`2026`) when that's all you remember, and `depth` can be a ring (`3`) or two (`3-4`). A `[[link]]` in the text to a page that exists counts as well.

If you rename a figure's file, add the old name to its `aliases`, and it stays where you put it.

The eight archetypes are a place to start. Rewrite them, delete the ones that say nothing to you, or add your own.

## Settings

`npm run new` writes `psyche-map.config.json` for you. To write it yourself, copy `config.example.json` and give the copy that name.

| Setting | What it does | Default |
| --- | --- | --- |
| `atlas` | The folder with your notes. `~/` is your home folder. | `~/Documents/Psyche Atlas` |
| `port` | Where the map is served. | `4640` |

## Privacy

- **Your dreams stay on your computer.** The map is served to that computer only, at `127.0.0.1`. Other websites can't read it or write to it, and the page isn't allowed to load anything from outside.
- **Your notes stay as you wrote them.** The app adds a new file when you press Add and never edits one that exists. Where you've dragged things is kept in one file in the same folder, `Psyche Map placements.json`.
- **Syncing is up to you.** If your Documents folder goes to iCloud or Dropbox, your dreams go with it. Pick another folder if you'd rather they didn't.

## Mac app

On a Mac you can have the map in a window of its own, which starts and stops the server for you.

```bash
npm run app               # builds mac/Psyche Map.app
npm run app -- --install  # also copies it to /Applications
```

It needs Xcode's command line tools (`xcode-select --install`). Run `npm run new` first, because the app takes the folder from your settings when it's built. Build it again if you move the folder. It's signed only for your own Mac, so it isn't meant to be passed around.

## Limits

- Built and used on a Mac, and tested in Chrome and in Safari's engine. Firefox and Linux should work, and Windows hasn't been tried.
- A map with 1,500 dreams takes about four seconds to open on a Mac mini. Nothing bigger has been tried.
- The app is in English. Your dreams can be in any language, though the list of words that come back only knows which little words to leave out in English.
- Words are matched whole, give or take a plural *s*. Where a word changes its ending, list each form: *șarpe, șarpele, șerpi*. In Chinese, Japanese, Korean and Thai the app doesn't find names in the text, so type them under **Who else was in it**.
- It's made for one person. There are no accounts, and two people need two folders.

## License

[MIT](LICENSE). The typefaces are [EB Garamond](https://github.com/octaviopardo/EBGaramond12), [Overpass](https://github.com/RedHatOfficial/Overpass) and [Jost](https://github.com/indestructible-type/Jost), all under the SIL Open Font License, and the map is drawn with [D3](https://d3js.org).

This is shared as is. I can't promise fixes, new features or replies to issues. You're welcome to fork it and make it your own.

Built by [Claudia Vaduvescu](https://github.com/cvdvs) with Claude Code.
