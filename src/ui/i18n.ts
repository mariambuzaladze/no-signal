/** All player-facing text. Add a language by adding a column with the same keys. */
const ka = {
  tagline: 'ვარკეთილი, დილის 8:47. ბოლო სადგური: მატარებელი ცარიელი მოდის.',
  start: 'დაწყება',
  resume: 'გაგრძელება',
  restart: 'თავიდან',
  paused: 'პაუზა',
  soundOn: 'ხმა: ჩართულია',
  soundOff: 'ხმა: გამორთულია',
  otherLanguage: 'English',
  rotate: 'მოატრიალე ტელეფონი',
  rotateHint: 'თამაში ვერტიკალურ რეჟიმში მუშაობს.',
  closesIn: 'კარის დაკეტვამდე',
  stamina: 'ენერგია',
  shove: 'ბიძგი',
  excuse: 'ბოდიში',
  pauseLabel: 'პაუზა',
  keyMove: 'მოძრაობა', keyLook: 'მიმოხედვა', keyMouse: 'მაუსი', keySprint: 'სირბილი', keyShove: 'ბიძგი',
  keyExcuse: 'ბოდიშის მოხდა', keyPause: 'პაუზა',
  touchMove: 'ჯოისტიკი: სიარული. ბოლომდე გასწიე და გაიქცევი.',
  touchLook: 'მარჯვენა მხარე: მიმოხედვა.',
  touchShove: 'ბიძგი: გზის გაკვალვა. ენერგიას ხარჯავს.',
  goalApproach: 'აირჩიე კარი, სანამ მატარებელი მოვა',
  goalBoarding: 'შედი ვაგონში',
  goalWarning: 'ფრთხილად, კარები იკეტება!',
  wonTitle: 'ჩაეტიე!',
  wonBody: 'შემდეგი სადგური: სამგორი.',
  wonSpare: 'კარის დაკეტვამდე დარჩა {s} წმ.',
  lostTitle: 'მატარებელი წავიდა',
  lostBody: 'შენ ბაქანზე დარჩი.',
  shoved0: 'ფრთხილად!', shoved1: 'რას შვრები?!', shoved2: 'ვაიმე!', shoved3: 'სად გარბიხარ?', shoved4: 'ნუ მაწვებით!',
  excused0: 'გაიარეთ', excused1: 'კი, კი...', excused2: 'მობრძანდით',
};
export type TextKey = keyof typeof ka;

const en: Record<TextKey, string> = {
  tagline: 'Varketili, 8:47 in the morning. End of the line: the train comes in empty.',
  start: 'Start',
  resume: 'Resume',
  restart: 'Restart',
  paused: 'Paused',
  soundOn: 'Sound: on',
  soundOff: 'Sound: off',
  otherLanguage: 'ქართული',
  rotate: 'Turn your phone',
  rotateHint: 'The game plays in portrait.',
  closesIn: 'Doors close in',
  stamina: 'Stamina',
  shove: 'Shove',
  excuse: 'Excuse me',
  pauseLabel: 'Pause',
  keyMove: 'Move', keyLook: 'Look', keyMouse: 'Mouse', keySprint: 'Sprint', keyShove: 'Shove',
  keyExcuse: 'Say excuse me', keyPause: 'Pause',
  touchMove: 'Joystick: walk. Push it all the way to run.',
  touchLook: 'Right side: look around.',
  touchShove: 'Shove: clear a path. Costs stamina.',
  goalApproach: 'Pick a door before the train arrives',
  goalBoarding: 'Get on the train',
  goalWarning: 'Caution, the doors are closing!',
  wonTitle: 'You squeezed in!',
  wonBody: 'Next station: Samgori.',
  wonSpare: '{s} s to spare.',
  lostTitle: 'The train left',
  lostBody: 'You are still on the platform.',
  shoved0: 'Careful!', shoved1: 'What are you doing?!', shoved2: 'Ouch!', shoved3: 'Where are you running?', shoved4: 'Stop pushing!',
  excused0: 'Go ahead', excused1: 'Yes, yes...', excused2: 'After you',
};

export type Language = 'ka' | 'en';
const TABLES: Record<Language, Record<TextKey, string>> = { ka, en };
export const BARKS = {
  shoved: ['shoved0', 'shoved1', 'shoved2', 'shoved3', 'shoved4'],
  excused: ['excused0', 'excused1', 'excused2'],
} as const satisfies Record<string, readonly TextKey[]>;

const KEY = 'no-signal.language';

export class I18n {
  language: Language = 'ka';
  constructor() {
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
  t(key: TextKey): string {
    return TABLES[this.language][key];
  }
}
