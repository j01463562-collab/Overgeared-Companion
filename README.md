# Overgeared Companion 5.5

The game panel for the **Overgeared Living World** card in SillyTavern. It reads the WORLD STATE and COMBAT panels the card writes, shows your hero and the world around them, and quietly tells the story what day it is, who's in the room, what the sky's doing and who has a reason to write to you. It never calls a model, needs no key and works offline. All pictures and maps are in this folder.

You don't have to do anything. Install it once, press one button, play.

## New in 5.6.0: SillyTavern and Lumiverse, and a real window

- **One folder for both apps.** The same GitHub repository installs in SillyTavern and in Lumiverse.
- **It behaves like a window.** Drag it by its top, pull any edge or corner to resize it. Double-click the top to put it back. It remembers its place and size. Maps and picture windows do the same on a wide screen.

**Lumiverse:** Extensions → Install from Source → paste the link of your repository. It asks for these permissions, please allow them all: interceptor, generation.
**SillyTavern:** Extensions → Install extension → paste the same link.

The files must lie at the top of the repository: `spindle.json` and `manifest.json` have to be visible on its first page, not inside a folder. If Lumiverse says "No spindle.json found", that is the reason.

## Install

Updating from an older version: delete the old folder first, then do the same. Your builds are saved in the chats and stay.

1. Close SillyTavern.
2. Unzip, then put the folder `Overgeared-Companion` into `SillyTavern/data/default-user/extensions/`.
3. Start SillyTavern and open a chat with the card. The panel is at the top right.
4. If a strip says that settings hold the world back, press its button. It links the card's lorebook, allows the card's scripts and gives the story enough room (context 250,000 if your model reads that much, replies of 2,500 tokens, a lorebook that isn't cut off). "Put my old settings back" undoes it.

Closed it? Open it again with the round hammer button or from the wand menu: **Overgeared Companion**.

On a phone the panel waits behind that round button, top right, so the story has the screen. Tap it and a sheet opens with everything in it; × puts it away. Faces, short headers, quest windows and the music work without opening it.

## What runs by itself

- **Who's here.** Every inn, shop, gate and workshop has its people and their hours. Arrive at nine and the innkeeper's behind the bar; at four in the morning she isn't. The Scene tab shows who's likely in.
- **Chance meetings.** Travellers, players, old acquaintances. More when you enter a town, seldom in a cave, never in a fight or a tender moment, never twice in a row. Whoever turns up is loaded as a whole person.
- **Letters, whispers, calls.** People you know write first if they have a reason. The more they like you, the oftener.
- **The great story.** Canon events come on their dates, with or without you. If one is big enough, the system announces it. What's coming stays covered until you ask.
- **Small stories, feasts, secrets.** 57 side stories, 19 feasts and 16 hidden questlines come up by date and place.
- **Sky, seasons, sound.** Weather that the story knows about too, a background for the place you're in, and the music that belongs to it.
- **Your sheet.** Level, bars, stats, skills, quests, bag, money on both sides of the capsule, titles.
- **Your points.** A new level pays its points once, and the companion spends them for you by your class: new skills first, then stats, and it saves up when an ultimate is about to open. See "Points" below if you'd rather do it yourself.
- **Luck.** The rating of the next loot or craft is rolled in the background from LUK and DEX.

## The music

146 pieces, written for this world, nearly all without words. They start by themselves with your first tap and change with the scene.

- **Every place** of the 177 has its own choice, usually two or three pieces, often different ones at night. A royal castle dances. A Yatan castle has an organ, a harpsichord and nobody in the mirror. Vampires, demons, ice, soldiers and ruins each have a castle music of their own.
- **At the forge** the hammer sets the beat as soon as you start forging. When something legendary is finished, it gets its own piece.
- **Every one of the 37 raid bosses** has its own theme. It speeds up a little as the boss weakens. Yatan's cult fights to a cathedral organ, his servants to something worse, and Yatan himself brings an opera choir.
- **The 🔊 button** at the top opens the player: pause, a slider to jump back or ahead, back, next, and **Radio**, which shuffles through everything wherever you are. Tap Radio again and the scene chooses. "All 146 pieces" plays any one you like.
- **Three switches**, each with its own volume: music, sound effects, ambience.

## Points

The switch **Spend my points for me** sits in the Stats tab and in the gear menu. It's on in new chats.

- **Lean on** tells it what you care about: strength, speed, magic, or whatever your class lives on.
- **Take back** undoes the last step. The switch goes off with it, so your choice stays yours.
- Or say it in the chat: "I'll place my own points". The switch follows, and it comes back on when you hand the job back.
- **Correct the numbers** lets you write level, stats and points by hand if the story and the sheet disagree.
- Ten levels at once pay for all ten. A reward of "+10 stat points" arrives. If you swipe, edit or delete a reply, what it gave goes back too.
- A chat you started with an older version keeps its open points, and the switch is off there until you turn it on.

## Size and place

Pull any corner to make the panel bigger or smaller, on a phone too. Pull the top bar to move it. Two quick taps on the top bar put it back.

## The eight settings of the world

Gear menu, "This world": NPCs, letters, news, quests, story, danger, levels, romance. The same words work in the chat: `set danger to soft`. They're saved with that chat. None of them outranks you: what you write as done is done.

## The tabs

- **Scene.** Who's in the room, their bars and both meters, the fight with its phases and what the enemy's about to do, who's usually here at this hour.
- **World.** Date, how far the arc has gone, news, what towns think of you, the job board, your world rank, things of yours that are out there and who has them.
- **Bonds.** Everybody you've dealt with. ◆ is friendship, -100 to 100. ♥ is romance, 0 to 100, and appears only once a grown person's heart has moved. A marriage with an NPC has its own box with ring, mood and month.
- **Skills.** You only ever see the trees you own: 86 classes with 1,088 skills, skills of your blood, skills you made up. One point a level, an ultimate costs three. If you write in the story that a skill works, it wakes up here too.
- **Stats, Quests, Bag, Guild.** Quest windows have Accept and Decline. The guild has its own tree with 25 skills.
- **Yours.** Home, shop, land with its five needles, mounts, pets. Each gets a page the moment you own one.
- **Maps** of Satisfy, Japan and Tokyo. Satisfy starts nearly empty and fills as you travel or hear of places. 177 places with pictures.
- **Books.** Monsters, raid bosses, peoples, arenas, spells, trades, shops, dungeons, gear sets, achievements, and a collection of everything you've found or made.
- **People.** 914 of them with a picture, an outfit and a body for every stretch of the story, and what they wear outside the game. Later looks stay covered until you ask.
- **Leaderboard.** The ranking of your arc with you on it, by name or as Anonymous.

## Settings worth knowing

- **Short headers in the chat**: two lines instead of twenty. A tap opens one.
- **The map starts nearly empty**, **Title cards**, **Weather**, **Show spoilers**: on or off.
- Playing somebody from the books? **Unlock all up to my level**.

## What it adds to the prompt

Short notes per reply, together about 250 to 800 tokens. Nothing is added in chats with other cards.

## Good to know

- The build is saved inside the chat and follows its branches. It isn't a story save. For that, type `SAVE GAME` in the chat. Nothing is saved behind your back.
- Changing the opening before you play starts a fresh build.
- For 152 people the picture is official art or fan art of that person, by arc; where an arc has none you see the nearest one, an older one first, and the page says so. The others wear look-alike anime art by other artists. The page names the artist.
- Drawn figures are gone. Only the maps and the guild crests are ours. The world map is our own drawing: the books give directions and neighbours, never a full map.
- Please keep the picture folder to yourself and don't repost it. Every artist and source is in CREDITS.md.
- The music makes the folder big, about 165 MB. It plays from the folder, never from the internet.
- iPhone and iPad: sound starts with your first tap and comes back after a call. The music should play with the silent switch on too. We could only test that with a stand-in for Safari, not on a real iPhone.
- Tested in SillyTavern 1.20.1 with a stand-in for the model, not in months of real play.
