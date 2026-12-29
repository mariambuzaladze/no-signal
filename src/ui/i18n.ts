/** All player-facing text. Add a language by adding a column with the same keys. */
const ka = {
  tagline: 'კონტროლიორი უკან მოგდევს. როცა კარი დაიკეტება, ის და შენ სხვადასხვა მხარეს უნდა იყოთ.',
  start: 'დაწყება',
  resume: 'გაგრძელება',
  restart: 'თავიდან',
  paused: 'პაუზა',
  soundOn: 'ხმა: ჩართულია',
  soundOff: 'ხმა: გამორთულია',
  otherLanguage: 'English',
  rotate: 'მოატრიალე ტელეფონი',
  rotateHint: 'თამაში ვერტიკალურ რეჟიმში მუშაობს.',
  crowd: 'ბაქანი',
  open: 'თავისუფალი', packed: 'ხალხმრავალი', uneven: 'დაბრკოლებები',
  trainIn: 'კარი გაიღება',
  closesIn: 'კარი დაიკეტება',
  stamina: 'ენერგია',
  barge: 'გაარღვიე', vault: 'გადაახტი', breakFree: 'დაუსხლტი!',
  pauseLabel: 'პაუზა',
  keyMove: 'მოძრაობა', keyLook: 'კამერა', keyMouse: 'მაუსი', keySprint: 'სირბილი',
  keyAction: 'გარღვევა, გადახტომა, დასხლტომა', keyView: 'კამერის შეცვლა', keyRestart: 'თავიდან', keyPause: 'პაუზა',
  touchMove: 'ჯოისტიკი: მოძრაობა. ბოლომდე გასწიე და გაიქცევი.',
  touchAction: 'ღილაკი: გაარღვიე ხალხი, გადაახტი დაბრკოლებას, დაუსხლტი კონტროლიორს.',
  touchLook: 'გადაუსვი თითი ეკრანს: კამერა.',
  run: 'გაიქეცი!',
  slipped: 'გაუსხლტი!',
  grabbed: 'დაგიჭირა!',
  escaped: 'თავი დააღწიე! მეორედ აღარ გაგიშვებს.',
  goalApproach: 'არ დაგიჭიროს, სანამ მატარებელი მოვა',
  goalSame: 'თქვენ ერთ მხარეს ხართ',
  goalOpposite: 'სხვადასხვა მხარეს ხართ. ასე დარჩი!',
  goalNever: 'ის ვაგონშია. ჯერ ვაგონში უნდა შეხვიდე',
  you: 'შენ', him: 'კონტროლიორი',
  platform: 'ბაქანი', train: 'ვაგონი',
  metres: 'მ',
  wonTitle: 'გაექეცი!',
  lostTitle: 'ამჯერად ვერ გაექეცი',
  caughtTitle: 'დაგიჭირა!',
  boardedAlone: 'კარი დაიკეტა: შენ ვაგონში ხარ, კონტროლიორი ბაქანზე დარჩა.',
  baitedAboard: 'კონტროლიორი ვაგონში შეიტყუე და გარეთ გამოასწარი. ის მიდის, შენ რჩები.',
  neverBoarded: 'კონტროლიორი ვაგონშია, მაგრამ შენ მატარებელში საერთოდ არ შესულხარ და გაგასწრო. ჯერ შედი, მერე გამოასწარი.',
  bothOnTrain: 'კარი დაიკეტა და კონტროლიორიც მატარებელშია. გასაქცევი აღარსად არის.',
  bothOnPlatform: 'კარი დაიკეტა და ორივე ბაქანზე დარჩით. მატარებელი წავიდა.',
  caught: 'კონტროლიორმა ხელი ჩაგავლო, სანამ კარი დაიკეტებოდა.',
  shoved0: 'ფრთხილად!', shoved1: 'რას შვრები?!', shoved2: 'ვაიმე!', shoved3: 'სად გარბიხარ?', shoved4: 'ნუ მაწვებით!',
};
export type TextKey = keyof typeof ka;

const en: Record<TextKey, string> = {
  tagline: 'The inspector is right behind you. When the train doors close, be on the opposite side from him.',
  start: 'Start',
  resume: 'Resume',
  restart: 'Restart',
  paused: 'Paused',
  soundOn: 'Sound: on',
  soundOff: 'Sound: off',
  otherLanguage: 'ქართული',
  rotate: 'Turn your phone',
  rotateHint: 'The game plays in portrait.',
  crowd: 'Platform',
  open: 'Open', packed: 'Packed', uneven: 'Obstacles',
  trainIn: 'Doors open in',
  closesIn: 'Doors close in',
  stamina: 'Stamina',
  barge: 'Barge', vault: 'Vault', breakFree: 'Break free!',
  pauseLabel: 'Pause',
  keyMove: 'Move', keyLook: 'Camera', keyMouse: 'Mouse', keySprint: 'Sprint',
  keyAction: 'Barge, vault, break free', keyView: 'Switch camera', keyRestart: 'Restart', keyPause: 'Pause',
  touchMove: 'Joystick: move. Push it all the way to run.',
  touchAction: 'Button: barge through people, vault obstacles, break free.',
  touchLook: 'Swipe the screen: turn the camera.',
  run: 'Run!',
  slipped: 'You slipped away!',
  grabbed: 'He has you!',
  escaped: 'You broke free! It will not work twice.',
  goalApproach: 'Stay out of reach until the train comes',
  goalSame: 'You are on the same side',
  goalOpposite: 'Opposite sides. Keep it that way!',
  goalNever: 'He is aboard, but you never were. Get on first',
  you: 'You', him: 'Inspector',
  platform: 'platform', train: 'train',
  metres: 'm',
  wonTitle: 'You got away!',
  lostTitle: 'No escape this time',
  caughtTitle: 'He got you!',
  boardedAlone: 'The doors closed with you aboard and the inspector still on the platform.',
  baitedAboard: 'You lured the inspector onto the train and slipped off before the doors closed. He leaves, you stay.',
  neverBoarded: 'The inspector is on the train, but you never got on, so you just missed it. Lure him: get on first, then slip off.',
  bothOnTrain: 'The doors closed with the inspector on the train too. There is nowhere left to run.',
  bothOnPlatform: 'The doors closed with both of you on the platform. The train has gone.',
  caught: 'The inspector grabbed you before the doors closed.',
  shoved0: 'Careful!', shoved1: 'What are you doing?!', shoved2: 'Ouch!', shoved3: 'Where are you running?', shoved4: 'Stop pushing!',
};

export type Language = 'ka' | 'en';
const TABLES: Record<Language, Record<TextKey, string>> = { ka, en };
export const BARKS = ['shoved0', 'shoved1', 'shoved2', 'shoved3', 'shoved4'] as const satisfies readonly TextKey[];

const KEY = 'no-signal.language';

/** The chosen language, remembered between visits, and the texts in it. */
export class I18n<K extends string = TextKey> {
  language: Language = 'ka';
  constructor(private readonly tables: Record<Language, Record<K, string>> = TABLES as Record<Language, Record<K, string>>) {
    try {
      if (localStorage.getItem(KEY) === 'en') this.language = 'en';
    } catch {
      /* Storage can be blocked; Georgian is the default. */
    }
  }
  toggle(): void {
    this.language = this.language === 'ka' ? 'en' : 'ka';
    try {
      localStorage.setItem(KEY, this.language);
    } catch {
      /* Not essential. */
    }
  }
  t(key: K): string {
    return this.tables[this.language][key];
  }
}
