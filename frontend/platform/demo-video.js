// A short talk written for the demo, so the site shows the real panel without
// borrowing anyone's video. Each row is [start in seconds, words].
const TALK = [
  [0, "Leave a loaf on the counter for two days and it goes hard."],
  [4, "Most people say it dried out. That is mostly wrong."],
  [9, "You can seal bread in a bag, lose almost no water at all, and it still goes stale."],
  [16, "So what is going on? It comes down to starch."],
  [21, "Flour is about seventy percent starch, packed in tiny grains."],
  [27, "In those grains the starch molecules sit in tidy, tight rows. That is a crystal."],
  [34, "When you bake, the dough passes sixty degrees Celsius, the grains soak up water and swell."],
  [42, "The rows fall apart. The starch turns into a soft gel, and that gel is your fluffy crumb."],
  [50, "Then the bread cools, and the molecules slowly start lining up again."],
  [57, "Food scientists call that retrogradation. The starch is going back to being a crystal."],
  [65, "As it does, it squeezes water out of the gel and into the crust."],
  [71, "That is why old bread has a tough crumb and a leathery crust at the same time."],
  [79, "Now, the part that surprises people. The fridge is the worst place for bread."],
  [86, "Starch crystallises fastest just above freezing, at around four degrees."],
  [93, "Which is exactly the temperature of your fridge."],
  [97, "In one classic test, bread kept in the fridge for one day was as stale as bread kept on the counter for six."],
  [107, "The freezer is a different story."],
  [110, "Below about minus eighteen the molecules can hardly move, so they can't line up. Staling nearly stops."],
  [119, "So here is what I do. The day I buy a loaf, I slice it."],
  [125, "I keep what I'll eat in two days on the counter, cut side down on the board, or in a paper bag."],
  [134, "Everything else goes in the freezer in a sealed bag, straight away, while it's fresh."],
  [142, "Slices go from the freezer into the toaster. No thawing."],
  [148, "Don't use plastic for a crusty loaf on the counter. It traps the water and the crust goes soft, and then you get mould."],
  [158, "Can you save bread that is already stale? Yes, and this is the good news."],
  [164, "Those crystals melt again at sixty degrees. Heat undoes staling."],
  [170, "Run the whole loaf under the tap for a second. Really, just wet the crust."],
  [177, "Then put it in the oven at one hundred and eighty degrees for six to eight minutes."],
  [185, "The water turns to steam, the starch goes back to a gel, and the crust crisps up."],
  [192, "Eat it within the hour though. The second time round it goes stale much faster, because you've driven water out."],
  [201, "And you can only do it once or twice."],
  [205, "What about bread from the supermarket that stays soft for a week?"],
  [210, "That usually has enzymes in it, called amylases, that snip the starch into shorter pieces."],
  [218, "Short pieces are bad at lining up, so it stays soft. Fat and sugar help too."],
  [225, "That's why brioche keeps longer than a baguette. A baguette has neither, so it's best the day it's baked."],
  [234, "Sourdough sits in between. The acid slows staling a little, and slows mould a lot."],
  [242, "And if it does get past saving, you have breadcrumbs, or French toast, or panzanella."],
  [249, "Dry, stale bread soaks up more egg or dressing than fresh bread without falling apart."],
  [256, "So, short version. Counter for two days, freezer for the rest, never the fridge."],
  [263, "And if it's gone hard, water, oven, eight minutes."],
];

const LENGTH = 270;

export const DEMO_ID = "uChatDemo01";
export const DEMO_VIDEO = {
  title: "Why bread goes stale, and how to bring it back",
  author: "Demo talk",
  duration: LENGTH,
  segments: TALK.map(([t, text], i) => ({ t, d: (TALK[i + 1]?.[0] ?? LENGTH) - t, text })),
};

export const DEMO_ANSWERS = [
  {
    match: /fridge|refrigerat|cold/i,
    text: "Don't. The fridge is the worst place for bread [1:19]. Starch crystallises fastest at around 4 degrees, which is fridge temperature [1:26]. In the test the speaker mentions, one day in the fridge staled bread as much as six days on the counter [1:37].\n\nThe freezer is fine, because the molecules can hardly move there [1:50].",
  },
  {
    match: /stale|save|revive|bring|fix|hard|oven|reheat/i,
    text: "Yes, once or twice [3:21].\n\n1. Wet the crust under the tap for a second [2:50].\n2. Bake it at 180 degrees for 6 to 8 minutes [2:57].\n3. Eat it within the hour, since it stales faster the second time [3:12].\n\nIt works because the starch crystals melt again at 60 degrees [2:44].",
  },
  {
    match: /sourdough|brioche|baguette|supermarket|soft|which bread|longest/i,
    text: "Bread with fat, sugar or added enzymes stays soft longest.\n\n- **Supermarket loaves:** enzymes cut the starch into short pieces that can't line up well [3:30].\n- **Brioche:** the fat and sugar help [3:38].\n- **Sourdough:** the acid slows staling a little and mould a lot [3:54].\n- **Baguette:** has none of these, so eat it the day it's baked [3:45].",
  },
];

export const DEMO_KINDS = {
  summary:
    "Bread goes stale because its starch turns back into crystals, not because it dries out.\n\n- Bread sealed in a bag loses almost no water and still goes stale [0:09].\n- Baking turns starch into a soft gel. As it cools, the starch lines up again [0:42, 0:50].\n- The fridge speeds that up more than anywhere else [1:19].\n- Freezing nearly stops it, so slice the loaf and freeze what you won't eat in two days [1:50, 2:14].\n- Heat reverses staling: wet the crust, then 6 to 8 minutes at 180 degrees [2:50, 2:57].",
  chapters:
    "- [0:00] Stale isn't the same as dry\n- [0:16] What starch does when bread bakes and cools\n- [1:19] Why the fridge makes it worse\n- [1:47] Freezing, and how to store a loaf\n- [2:38] Bringing stale bread back\n- [3:25] Why some breads stay soft\n- [4:02] What to do with bread past saving",
  notes:
    "- **Starch grains:** flour is about 70% starch, packed in tight rows, which is a crystal [0:21, 0:27].\n- **Gel:** above 60 degrees the grains take in water, swell and lose their rows. This makes the soft crumb [0:34, 0:42].\n- **Retrogradation:** as bread cools the starch slowly becomes a crystal again and pushes water into the crust [0:57, 1:05].\n- **Temperature:** fastest at about 4 degrees, nearly stopped below minus 18 [1:26, 1:50].\n- **Amylases:** enzymes that cut starch into short pieces, which line up badly [3:30].\n\nWorth remembering:\n\n- Counter for two days, freezer for the rest, never the fridge [4:16].\n- Water, oven, eight minutes [4:23].",
  quiz: JSON.stringify({
    questions: [
      { q: "Why does bread go stale even in a sealed bag?", options: ["Its water evaporates through the plastic", "Its starch turns back into crystals", "The yeast keeps working", "The fat in it goes off"], answer: 1, why: "The starch lines up again as the bread cools, with or without losing water.", time: "0:57" },
      { q: "Where does bread go stale fastest?", options: ["In the freezer", "On the counter", "In the fridge", "In a paper bag"], answer: 2, why: "Starch crystallises fastest just above freezing.", time: "1:26" },
      { q: "What do you do before reheating a stale loaf?", options: ["Wet the crust", "Slice it", "Freeze it", "Wrap it in plastic"], answer: 0, why: "The water turns to steam in the oven and helps the starch become a gel again.", time: "2:50" },
      { q: "What do amylases do in supermarket bread?", options: ["Add sweetness only", "Kill mould", "Trap water in the crust", "Cut starch into shorter pieces"], answer: 3, why: "Short pieces are bad at lining up, so the bread stays soft.", time: "3:30" },
    ],
  }),
};
