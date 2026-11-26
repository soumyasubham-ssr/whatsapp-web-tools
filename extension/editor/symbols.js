/* WhatsApp Web Tools — Editor symbol data (isolated world). TASK-026.
 * Our own hand-written list (English keywords). Post Formatter's emoji-words-*.json is not used.
 *
 *   window.__wabSymbols = { emoji: [{ c, k, cat }], symbols: [{ c, k, cat }], currency: [...], kaomoji: [...],
 *                           search(tab, query) }
 */
(() => {
  'use strict';
  if (window.__wabSymbols) return;

  // "char keywords…" per line, grouped by category
  const EMOJI = {
    Smileys: `😀 grin happy smile|😃 smile happy joy|😄 laugh happy|😁 beam grin|😆 laugh lol|😅 sweat relief|🤣 rofl laugh|😂 joy tears laugh lol|🙂 slight smile|🙃 upside down|😉 wink|😊 blush happy|😇 angel innocent|🥰 love hearts|😍 heart eyes love|🤩 star struck wow|😘 kiss|😋 yum tasty|😛 tongue|😜 wink tongue crazy|🤪 zany crazy|🤑 money|🤗 hug|🤭 oops giggle|🤫 shush quiet|🤔 think hmm|🤐 zip mouth|🤨 raised eyebrow doubt|😐 neutral|😑 expressionless|😶 no mouth|😏 smirk|😒 unamused|🙄 eye roll|😬 grimace awkward|😌 relieved|😔 pensive sad|😪 sleepy|😴 sleep zzz|😷 mask sick|🤒 fever sick|🤕 hurt|🤢 nausea|🤮 vomit|🥵 hot|🥶 cold|🥴 woozy|😵 dizzy|🤯 mind blown|🤠 cowboy|🥳 party celebrate|😎 cool sunglasses|🤓 nerd|🧐 monocle curious|😕 confused|😟 worried|🙁 frown|😮 open mouth wow|😯 hushed|😲 astonished shock|😳 flushed|🥺 pleading puppy|😦 frowning|😧 anguished|😨 fearful|😰 anxious|😥 sad relieved|😢 cry tear sad|😭 sob cry|😱 scream fear|😖 confounded|😣 persevere|😞 disappointed|😓 downcast sweat|😩 weary|😫 tired|🥱 yawn bored|😤 triumph huff|😡 angry rage|😠 angry mad|🤬 swear cursing|😈 devil smile|💀 skull dead|💩 poop|🤡 clown|👻 ghost|👽 alien|🤖 robot|😺 cat smile`,
    Gestures: `👋 wave hello bye|🤚 raised back hand|✋ hand stop high five|🖖 vulcan|👌 ok perfect|🤌 pinched fingers|🤏 pinch small|✌️ victory peace|🤞 fingers crossed luck|🤟 love you|🤘 rock horns|🤙 call me|👈 point left|👉 point right|👆 point up|👇 point down|☝️ index up|👍 thumbs up like yes|👎 thumbs down dislike no|✊ fist|👊 punch|🤛 fist left|🤜 fist right|👏 clap applause|🙌 raise hands celebrate|👐 open hands|🤲 palms up|🤝 handshake deal agree|🙏 pray thanks please|✍️ write|💪 strong muscle flex|🧠 brain smart|👀 eyes look|👁️ eye|👂 ear|👃 nose|👄 mouth lips`,
    People: `👶 baby|🧒 child|👦 boy|👧 girl|🧑 person|👨 man|👩 woman|🧓 older person|👴 old man|👵 old woman|👨‍💻 man technologist developer|👩‍💻 woman technologist developer|👨‍🏫 teacher man|👩‍🏫 teacher woman|👨‍🎓 graduate man|👩‍🎓 graduate woman|👨‍⚕️ doctor man|👩‍⚕️ doctor woman|👮 police|🕵️ detective|👷 construction worker|🤵 tuxedo|👰 bride|🤰 pregnant|🙋 raising hand|🙆 ok gesture|🙅 no gesture|🤷 shrug|🤦 facepalm|🙇 bow|💁 info desk|🧑‍🤝‍🧑 people holding hands|👪 family|👥 people group team|👤 person silhouette user`,
    Hearts: `❤️ red heart love|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🖤 black heart|🤍 white heart|🤎 brown heart|💔 broken heart|❣️ heart exclamation|💕 two hearts|💞 revolving hearts|💓 beating heart|💗 growing heart|💖 sparkling heart|💘 cupid arrow heart|💝 heart gift|💟 heart decoration|💯 hundred perfect|💢 anger|💥 boom collision|💫 dizzy star|💦 sweat drops|💨 dash fast|💬 speech bubble chat|💭 thought bubble|🗨️ speech left|💤 zzz sleep`,
    Nature: `🐶 dog|🐱 cat|🐭 mouse|🐰 rabbit|🦊 fox|🐻 bear|🐼 panda|🐨 koala|🐯 tiger|🦁 lion|🐮 cow|🐷 pig|🐸 frog|🐵 monkey|🐔 chicken|🐧 penguin|🐦 bird|🦅 eagle|🦉 owl|🐝 bee|🦋 butterfly|🐢 turtle|🐍 snake|🐙 octopus|🐬 dolphin|🐳 whale|🦈 shark|🌸 cherry blossom flower|🌹 rose flower|🌻 sunflower|🌷 tulip|🌱 seedling growth plant|🌿 herb leaf|🍀 four leaf clover luck|🍁 maple leaf|🌳 tree|🌴 palm tree|🌵 cactus|🌞 sun face|🌝 full moon face|🌙 crescent moon night|⭐ star|🌟 glowing star|✨ sparkles|⚡ lightning zap|🔥 fire hot lit|🌈 rainbow|☀️ sun sunny|⛅ cloud sun|☁️ cloud|🌧️ rain|❄️ snowflake cold|🌊 wave water|🌍 earth globe world`,
    Food: `🍎 apple|🍊 orange|🍋 lemon|🍌 banana|🍉 watermelon|🍇 grapes|🍓 strawberry|🥭 mango|🍍 pineapple|🥥 coconut|🥑 avocado|🍅 tomato|🌶️ chili hot|🌽 corn|🥕 carrot|🍞 bread|🧀 cheese|🍳 egg cooking|🍔 burger|🍟 fries|🍕 pizza|🌭 hot dog|🌮 taco|🍜 noodles ramen|🍛 curry rice|🍚 rice|🍣 sushi|🍦 ice cream|🍩 donut|🍪 cookie|🎂 birthday cake|🍰 cake|🧁 cupcake|🍫 chocolate|🍬 candy|☕ coffee tea hot|🍵 tea|🥤 drink cup|🍺 beer|🍷 wine|🥂 cheers toast celebrate|🍽️ plate dinner`,
    Activities: `⚽ football soccer|🏀 basketball|🏏 cricket|🎾 tennis|🏸 badminton|🏆 trophy win award|🥇 gold medal first|🥈 silver medal second|🥉 bronze medal third|🏅 medal sports|🎖️ military medal|🎯 target goal bullseye|🎮 video game|🎲 dice game|🧩 puzzle|🎨 art palette|🎬 movie clapper|🎤 microphone sing|🎧 headphones music|🎵 music note|🎶 music notes|🎸 guitar|🎹 piano|🥁 drum|🎉 party popper celebrate tada|🎊 confetti|🎈 balloon|🎁 gift present|🎀 ribbon|🎗️ reminder ribbon|🎟️ ticket|🏃 running|🚴 cycling|🧘 yoga meditation|🏋️ weight lifting gym`,
    Travel: `🚗 car|🚕 taxi|🚌 bus|🚑 ambulance|🚓 police car|🚲 bicycle|🛵 scooter|🏍️ motorcycle|🚂 train|🚆 train|✈️ airplane flight travel|🚀 rocket launch|🛸 ufo|🚁 helicopter|⛵ sailboat|🚢 ship|⚓ anchor|🏠 house home|🏡 home garden|🏢 office building|🏫 school|🏥 hospital|🏦 bank|🏨 hotel|🏪 store shop|🏛️ classical building|⛪ church|🕌 mosque|🛕 temple|🗼 tower|🗽 statue liberty|🏝️ island|🏖️ beach|⛰️ mountain|🌋 volcano|🗺️ map|🧭 compass|📍 pin location place|🚩 flag red|🏁 finish flag|🇮🇳 india flag`,
    Objects: `📱 phone mobile|💻 laptop computer|🖥️ desktop computer|⌨️ keyboard|🖨️ printer|🖱️ mouse|💾 floppy save|💿 cd|📷 camera photo|🎥 movie camera video|📞 telephone call|☎️ phone|📺 tv|📻 radio|⏰ alarm clock time|⌛ hourglass time|⏳ hourglass time|📡 satellite|🔋 battery|🔌 plug|💡 bulb idea light|🔦 flashlight|🕯️ candle|💰 money bag|💵 dollar money|💳 credit card payment|💎 gem diamond|⚖️ scale balance law|🔧 wrench tool fix|🔨 hammer|🛠️ tools|⚙️ gear settings|🔗 link chain|🔒 lock secure|🔓 unlock|🔑 key|🗝️ old key|🛡️ shield|✂️ scissors|📌 pushpin pin|📎 paperclip attach|📏 ruler|📐 triangle ruler|✏️ pencil|🖊️ pen|📝 memo note write|📄 page document|📃 page curl|📑 bookmark tabs|📊 bar chart|📈 chart up growth|📉 chart down|📅 calendar date|📆 calendar|🗓️ spiral calendar|📁 folder|📂 open folder|🗂️ dividers|📋 clipboard|📚 books study|📖 open book read|🔖 bookmark|🏷️ label tag|📧 email|📨 incoming envelope|📩 envelope arrow|📤 outbox|📥 inbox|📦 package box|📮 postbox|🗳️ ballot|🧾 receipt|🔍 search magnify|🔎 search|🔔 bell notification|🔕 no bell mute|📢 loudspeaker announce|📣 megaphone|🎓 graduation cap|💼 briefcase work|🧳 luggage|☂️ umbrella|🧪 test tube|🔬 microscope|🔭 telescope|💊 pill|🩺 stethoscope`,
    Symbols: `✅ check mark done yes|☑️ ballot check|✔️ heavy check|❌ cross no wrong|❎ cross button|➕ plus|➖ minus|➗ divide|✖️ multiply|❓ question|❔ white question|❗ exclamation|❕ white exclamation|‼️ double exclamation|⁉️ interrobang|⚠️ warning caution|🚫 prohibited no|⛔ no entry|🔴 red circle|🟠 orange circle|🟡 yellow circle|🟢 green circle|🔵 blue circle|🟣 purple circle|⚫ black circle|⚪ white circle|🟥 red square|🟩 green square|🟦 blue square|🔶 orange diamond|🔷 blue diamond|🔸 small orange diamond|🔹 small blue diamond|▶️ play|⏸️ pause|⏹️ stop|⏩ fast forward|⏪ rewind|🔄 repeat cycle|🔁 repeat|🔀 shuffle|⬆️ up arrow|⬇️ down arrow|⬅️ left arrow|➡️ right arrow|↗️ up right|↘️ down right|↩️ return|↪️ forward|🔝 top|🆕 new|🆓 free|🆗 ok|🆙 up|🆒 cool|🔟 ten|1️⃣ one|2️⃣ two|3️⃣ three|4️⃣ four|5️⃣ five|6️⃣ six|7️⃣ seven|8️⃣ eight|9️⃣ nine|0️⃣ zero|#️⃣ hash|*️⃣ asterisk|©️ copyright|®️ registered|™️ trademark|♻️ recycle|✳️ eight spoke|❇️ sparkle|〰️ wavy dash|➰ curly loop|🔱 trident|⚜️ fleur de lis|🔰 beginner`,
  };
  const SYMBOLS = {
    Arrows: '→ ← ↑ ↓ ↔ ↕ ⇒ ⇐ ⇑ ⇓ ⇔ ➜ ➔ ➙ ➛ ➝ ➞ ➟ ➠ ➡ ➤ ➥ ➦ ↗ ↘ ↙ ↖ ↩ ↪ ↺ ↻ ⟶ ⟵ ⟹ ⤴ ⤵ ▶ ◀ ▲ ▼ ► ◄ ‣ › ‹ » «',
    Bullets: '• ◦ ‣ ⁃ ∙ · ● ○ ◉ ◎ ◆ ◇ ❖ ■ □ ▪ ▫ ▸ ▹ ★ ☆ ✦ ✧ ✩ ✪ ✫ ✬ ✭ ✮ ✯ ✰ ❋ ✿ ❀ ❁ ✽ ✾ ❂',
    Checks: '✓ ✔ ☑ ☐ ☒ ✗ ✘ ✕ ✖ ⊠ ⊡ ✅ ❌',
    Math: '± × ÷ = ≠ ≈ ≡ ≤ ≥ < > ∞ √ ∛ ∑ ∏ ∫ ∂ ∆ ∇ π µ ° ‰ ¼ ½ ¾ ⅓ ⅔ ⅛ ¹ ² ³ ⁴ ⁿ ₀ ₁ ₂ ∈ ∉ ∩ ∪ ⊂ ⊃ ∀ ∃ ∴ ∵ ¬ ∧ ∨',
    Punctuation: '— – … ‘ ’ “ ” „ ‚ « » ‹ › ¡ ¿ ‽ § ¶ † ‡ ※ ⁂ ‖ ¦ © ® ™ ℠ № ℗ ℮',
    Lines: '─ ━ │ ┃ ┄ ┅ ═ ║ ╔ ╗ ╚ ╝ ╠ ╣ ╦ ╩ ╬ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼ ▬ ▭ ▮ ▯ ░ ▒ ▓ █',
    Shapes: '♠ ♣ ♥ ♦ ♤ ♧ ♡ ♢ ☀ ☁ ☂ ☃ ☄ ☎ ☏ ☘ ☙ ☚ ☛ ☜ ☞ ☝ ☟ ☮ ☯ ☸ ☹ ☺ ☻ ☼ ☽ ☾ ♀ ♂ ⚐ ⚑ ⚓ ⚔ ⚖ ⚙ ⚛ ⚡ ⚪ ⚫ ⛔ ✂ ✈ ✉ ✍ ✎ ✏ ✐ ✒ ❝ ❞ ❤ ❥ ❦ ❧',
    Music: '♩ ♪ ♫ ♬ ♭ ♮ ♯',
    Weather: '☀ ☁ ☂ ☃ ☄ ★ ☾ ☽ ❄ ❅ ❆ ✺ ✹ ✸',
  };
  const CURRENCY =
    '₹ Indian rupee inr|$ dollar usd|€ euro eur|£ pound gbp|¥ yen yuan jpy cny|₩ won krw|₽ ruble rub|₺ lira try|₴ hryvnia uah|₦ naira ngn|₱ peso php|₫ dong vnd|฿ baht thb|₪ shekel ils|₡ colon crc|₲ guarani pyg|₵ cedi ghs|₸ tenge kzt|₭ kip lak|₮ tugrik mnt|₼ manat azn|₾ lari gel|৳ taka bdt|₨ rupee pkr lkr npr|﷼ rial riyal sar irr|¢ cent|₿ bitcoin btc|Ξ ether eth|¤ currency|₠ ecu|₣ franc|₤ lira|₧ peseta|₯ drachma|₳ austral|₶ livre|₷ spesmilo|₰ pfennig|ƒ florin';
  const KAOMOJI = {
    Happy: '(◕‿◕) (｡◕‿◕｡) (＾▽＾) ヽ(・∀・)ﾉ (◠‿◠) (✿◠‿◠) ٩(◕‿◕)۶ (≧◡≦) ＼(^o^)／ (*^‿^*) (^_^) (^▽^) (´▽`) ◉‿◉',
    Love: '(♥ω♥) (´∀｀)♡ (◍•ᴗ•◍)❤ (｡♥‿♥｡) ♡(ˆ⌣ˆ)♡ (っ´ω`c)♡ (*˘︶˘*).｡.:*♡ ❤(ӦｖӦ｡)',
    Sad: '(╥﹏╥) (ಥ﹏ಥ) (｡•́︿•̀｡) (T_T) (；へ：) ( ´•︵•` ) (っ˘̩╭╮˘̩)っ (ノ_<。)',
    Angry: '(╬ಠ益ಠ) (ノಠ益ಠ)ノ彡┻━┻ ヽ(`Д´)ﾉ (｀ε´) (#`皿´) (╯°□°)╯︵ ┻━┻',
    Surprised: '(⊙_⊙) (°ロ°) (O_O) Σ(°△°|||) (◎_◎;) (゜゜) w(°ｏ°)w',
    Shrug: '¯\\_(ツ)_/¯ ┐(￣ヘ￣)┌ ╮(︶▽︶)╭ ┐(´～｀)┌ ¯\\(°_o)/¯',
    Animals: 'ʕ•ᴥ•ʔ (=^･ω･^=) U・ᴥ・U (•ㅅ•) (・⊝・) ∪･ω･∪ ʕ ·(エ)· ʔ',
    Actions: '(ง •̀_•́)ง ᕦ(ò_óˇ)ᕤ ( ˘▽˘)っ♨ (づ｡◕‿‿◕｡)づ (っ◔◡◔)っ ♪~ ᕕ( ᐛ )ᕗ (☞ﾟヮﾟ)☞ ☜(ﾟヮﾟ☜) (￣o￣) zzZZ',
  };

  const emoji = [];
  for (const [cat, list] of Object.entries(EMOJI)) {
    for (const item of list.split('|')) {
      const sp = item.indexOf(' ');
      emoji.push({ c: item.slice(0, sp), k: item.slice(sp + 1), cat });
    }
  }
  const symbols = [];
  for (const [cat, list] of Object.entries(SYMBOLS)) for (const c of list.split(' ').filter(Boolean)) symbols.push({ c, k: cat.toLowerCase(), cat });
  const currency = CURRENCY.split('|').map((item) => {
    const sp = item.indexOf(' ');
    return { c: item.slice(0, sp), k: item.slice(sp + 1), cat: 'Currency' };
  });
  const kaomoji = [];
  for (const [cat, list] of Object.entries(KAOMOJI)) for (const c of list.split(' ').filter(Boolean)) kaomoji.push({ c, k: cat.toLowerCase(), cat });

  const TABS = { emoji, symbols, currency, kaomoji };
  function search(tab, q) {
    const list = TABS[tab] || [];
    const s = String(q || '').trim().toLowerCase();
    if (!s) return list;
    const words = s.split(/\s+/);
    return list.filter((x) => words.every((w) => x.k.split(' ').some((k) => k.startsWith(w)) || x.cat.toLowerCase().startsWith(w) || x.c === w));
  }
  /** ":word" suggestions: emoji first, then kaomoji (by category) and symbols. */
  function suggest(word, filter = 'all', max = 8) {
    const w = String(word || '').toLowerCase();
    if (w.length < 2) return [];
    const pick = (list, kind) =>
      list
        .filter((x) => x.k.split(' ').some((k) => k.startsWith(w)) || x.cat.toLowerCase().startsWith(w))
        .map((x) => ({ ...x, kind, exact: x.k.split(' ')[0] === w }));
    let out = [];
    if (filter === 'all' || filter === 'emoji') out = out.concat(pick(emoji, 'emoji'));
    if (filter === 'all' || filter === 'kaomoji') out = out.concat(pick(kaomoji, 'kaomoji'));
    if (filter === 'all' || filter === 'symbols') out = out.concat(pick(symbols, 'symbols'), pick(currency, 'symbols'));
    out.sort((x, y) => Number(y.exact) - Number(x.exact));
    return out.slice(0, max);
  }

  window.__wabSymbols = { emoji, symbols, currency, kaomoji, search, suggest };
})();
