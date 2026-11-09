// ===== LOC: interface strings (client only; the server never loads this file) =====
// v1.4: the project had no localisation layer - every screen kept its Russian text inline. All LEVEL SHOP / item / E-hint
// strings now live here (one table, one language: Russian). New UI text should be added here instead of inline.
const LOC = {
  coin: "◉",
  key: { use: "E" },
  wpn: ["ПИСТОЛЕТ", "ДРОБОВИК", "РЕЛЬСОТРОН", "РПГ"],
  shop: {
    name: "МАГАЗИН", level: "УРОВЕНЬ: МАГАЗИН", sub: "30 СЕКУНД НА ПОКУПКИ",
    card: "ЗАПИСЬ · УРОВЕНЬ: МАГАЗИН", next: "МАГАЗИН", closing: "МАГАЗИН ЗАКРЫВАЕТСЯ", closed: "МАГАЗИН ЗАКРЫТ",
    entered: "ПОКУПАЙ ЗА СВОИ КОИНЫ", timer: "МАГАЗИН", left: "ОСТАЛОСЬ",
    lines: ["ЗДЕСЬ ДО СИХ ПОР ГУДЯТ ХОЛОДИЛЬНИКИ", "КАССИР ВЫШЕЛ. ДАВНО", "ЦЕНЫ НЕ МЕНЯЛИСЬ С 1996 ГОДА", "ПЛАТИ И УХОДИ. ТИХО", "СВЕТ ЗДЕСЬ НИКОГДА НЕ ГАСНЕТ"],
    signs: { shop: "МАГАЗИН", till: "КАССА", exit: "ВЫХОД", open: "ОТКРЫТО", posterA: ["ЦЕНЫ", "1996"], posterB: ["24", "ЧАСА"] },
  },
  // name: hint / feed, short: HUD, desc: second hint line
  items: {
    shotgun: { name: "ДРОБОВИК", short: "ДРОБОВИК", desc: "4 МАГАЗИНА · 24 ПАТРОНА · КЛАВИША 2", more: "+24 ПАТРОНА", tag: "ДРОБОВИК", res: "ЗАПАС" },
    rail: { name: "НЕОН-РЕЛЬСОТРОН", short: "РЕЛЬСОТРОН", desc: "ЛУЧ НАСКВОЗЬ ТОЛПЫ · 4 + 8 ЗАРЯДОВ · КЛАВИША 3", more: "+8 ЗАРЯДОВ В ЗАПАС", tag: "РЕЛЬСОТРОН", res: "ЗАПАС" },
    vest: { name: "БРОНЕЖИЛЕТ", short: "БРОНЯ", desc: "+50 БРОНИ · ПОГЛОЩАЕТ ПОЛОВИНУ УРОНА", more: "+50 БРОНИ", tag: "БРОНЯ" },
    take: { name: "ВТОРОЙ ДУБЛЬ", short: "ДУБЛЬ", desc: "ОДИН РАЗ СПАСАЕТ ОТ СМЕРТЕЛЬНОГО УДАРА", more: "", tag: "ДУБЛЬ" },
    gren: { name: "СТАТИК-ГРАНАТЫ ×3", short: "ГРАНАТА", desc: "РАЗРЯД ЗАМЕДЛЯЕТ ВРАГОВ · КЛАВИША G", more: "+3 ГРАНАТЫ", tag: "ГРАНАТЫ" },
    water: { name: "МИНДАЛЬНАЯ ВОДА", short: "ВОДА", desc: "САМА ВЫПЬЕТСЯ ПРИ HP НИЖЕ 35 · +40 HP", more: "+1 БУТЫЛКА", tag: "ВОДА" },
    bazooka: { name: "РПГ", short: "РПГ", desc: "1 В МАГАЗИНЕ + 6 В ЗАПАСЕ · КЛАВИША 4", more: "+12 РАКЕТ В ЗАПАС", tag: "РПГ", res: "ЗАПАС" },
    soda: { name: "ГАЗВОДА", short: "ГАЗВОДА", desc: "", more: "", tag: "ГАЗВОДА" },
    tape: { name: "ПОТЕРЯННАЯ КАССЕТА", short: "КАССЕТА", desc: "ПАУЗА: ВРАГИ ЗАМИРАЮТ НА 3 С", act: "ВКЛЮЧИТЬ" },
  },
  buy: {
    ok: "КУПЛЕНО", coins: "НЕ ХВАТАЕТ КОИНОВ", cap: "УЖЕ МАКСИМУМ", closed: "МАГАЗИН ЗАКРЫТ", far: "ПОДОЙДИ БЛИЖЕ",
    dead: "СЕЙЧАС НЕЛЬЗЯ", item: "ТОВАР НЕДОСТУПЕН", busy: "ПОДОЖДИ", have: "ЕСТЬ", max: "МАКС", need: "НУЖНО",
    other: "КУПИЛ", price: (n) => n + " ◉", drunk: "ГАЗВОДА ЕЩЁ ДЕЙСТВУЕТ", sale: "УЦЕНКА",
  },
  // АВТОМАТ ГАЗВОДЫ: syrups in BALANCE.items.soda.syrups order; `stat` names what the syrup boosts
  soda: {
    machine: "АВТОМАТ ГАЗВОДЫ", sign: "ГАЗВОДА", worn: "ГАЗВОДА ВЫДОХЛАСЬ",
    syrups: [{ name: "ТАРХУН", stat: "СТРЕЛЬБА" }, { name: "ДЮШЕС", stat: "СКОРОСТЬ" }, { name: "ВИШНЯ", stat: "УРОН" }, { name: "КРЕМ-СОДА", stat: "УРОН ПО ТЕБЕ" }],
    zones: (n) => "НА " + n + " " + (n % 10 === 1 && n % 100 !== 11 ? "ЗОНУ" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "ЗОНЫ" : "ЗОН"),
  },
  used: { water: "МИНДАЛЬНАЯ ВОДА: +40 HP", take: "ВТОРОЙ ДУБЛЬ: +40 HP", vest: "БРОНЕЖИЛЕТ РАЗРУШЕН", railOut: "РЕЛЬСОТРОН РАЗРЯЖЕН", bazookaOut: "РПГ РАЗРЯЖЕН" },
  coins: { zone: "ЗОНА", kill: "УБИЙСТВО", tape: "КАССЕТА", boss: "БОСС", run: "КОИНЫ ЗАБЕГА", lost: "КОИНЫ И ПРЕДМЕТЫ СГОРЕЛИ" },
  boss: { archon: "КОСТЯНОЙ АРХОНТ" },
  // КАССЕТНИК: boss bar name and short phase warnings
  cass: { name: "КАССЕТНИК", insert: "ВСТАВКА КАССЕТЫ", rage: "ЯРОСТЬ", rewind: "ПЕРЕМОТКА", ret: "КАССЕТА ВОЗВРАЩАЕТСЯ", pause: "⏸ СТОП-КАДР: НЕ ДВИГАЙСЯ", ff: "▶▶ РЫВОК", ffMe: "▶▶ РЫВОК НА ТЕБЯ", lash: "ПЛЁНКА: ПРЫГАЙ", enr: "НА ПОВТОРЕ" },
  ctl: { use: "КУПИТЬ / ВКЛЮЧИТЬ КАССЕТУ", gren: "СТАТИК-ГРАНАТА" },
  upg: {
    title: "УЛУЧШЕНИЕ", hint: "ВЫБЕРИ ОДНО · +4% НАВСЕГДА · МАКС 10", level: "УР.",
    dmg: { n: "УРОН", s: "УРОН", d: "ВСЁ ОРУЖИЕ +4%" },
    spd: { n: "СКОРОСТЬ", s: "СКОР", d: "ПЕРЕМЕЩЕНИЕ +4%" },
    resist: { n: "СТОЙКОСТЬ", s: "БРОН", d: "ПОЛУЧАЕМЫЙ УРОН -4%" },
    rate: { n: "СКОРОСТРЕЛЬНОСТЬ", s: "ТЕМП", d: "ТЕМП ОГНЯ +4%" },
    regen: { n: "РЕГЕНЕРАЦИЯ", s: "РЕГ", d: "ВОССТАНОВЛЕНИЕ HP +4%" },
    jump: { n: "ПРЫЖОК", s: "ПРЫЖ", d: "ВЫСОТА ПРЫЖКА +4%" },
    luck: { n: "УДАЧА", s: "УДАЧ", d: "ШАНС АПТЕЧКИ +4%" },
    med: { n: "МЕДИЦИНА", s: "МЕД", d: "ЛЕЧЕНИЕ АПТЕЧКИ +4%" },
    got: "УЛУЧШЕНИЕ ПОЛУЧЕНО",
  },
  // the browser refused to capture the mouse (e.g. Chromium throttles repeated pointer lock requests)
  lockFail: "КУРСОР НЕ ЗАХВАЧЕН · НАЖМИТЕ ЕЩЁ РАЗ",
};
// "[E] NAME — PRICE" pieces for the aim hint
function locPrice(n) { return LOC.buy.price(n | 0); }
