export type Language = 'my' | 'en';

export type AppPage = 'studio' | 'video-maker' | 'voiceover' | 'audio-room';

export type VoiceLanguage = 'my' | 'en';

export type VoiceGender = 'female' | 'male';

export type RecapTone = 'recap' | 'emotional' | 'suspense' | 'casual';

export interface VoicePreset {
  id: string;
  language: VoiceLanguage;
  gender: VoiceGender;
  nameMy: string;
  nameEn: string;
  tagMy: string;
  tagEn: string;
}

export interface SavedAudioClip {
  id: string;
  title: string;
  scriptText: string;
  voiceId: string;
  voiceLabel: string;
  voiceLanguage: VoiceLanguage;
  voiceGender: VoiceGender | 'custom';
  tone: RecapTone;
  durationSec: number;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  createdAt: number;
  blob: Blob;
  url: string;
}

export type VideoTransitionStyle = 'cut' | 'crossfade' | 'fade-black';

export type VideoMakerAspect = 'auto' | AspectRatio;

export interface VideoMakerClip {
  id: string;
  name: string;
  url: string;
  blob: Blob;
  thumbnailUrl: string;
  durationSec: number;
  width: number;
  height: number;
  sizeBytes: number;
  trimStartSec: number;
  trimEndSec: number;
  speed: number;
  muted: boolean;
  volume: number;
}

export type HandTypeId =
  | 'man'
  | 'woman'
  | 'lady'
  | 'baby_girl'
  | 'baby_boy'
  | 'cartoon_3d';

export type DisplayMode = 'tablet' | 'book' | 'scroll';

export type BookCoverStyle = 'classic' | 'linen' | 'royal' | 'frameless';

export type BookPageAspect = 'auto' | 'portrait' | 'square' | 'landscape';

export type DeskId = 'oak' | 'walnut' | 'linen' | 'custom';

export type CanvasInteractMode = 'play' | 'drag-photo' | 'drag-text';

export type SwipeStyle = 'slide' | 'polaroid' | 'flip';

export type AspectRatio = '9:16' | '1:1' | '16:9';

export type PhotoFit = 'cover' | 'contain';

export interface PhotoItem {
  id: string;
  url: string;
  name: string;
  caption: string;
  liked: boolean;
  isSample?: boolean;
  /** Per-photo zoom multiplier (0.50 to 2.50, default 1.0) */
  scale: number;
  /** Per-photo horizontal pan offset (-100 to +100 %, default 0) */
  offsetX: number;
  /** Per-photo vertical pan offset (-100 to +100 %, default 0) */
  offsetY: number;
  /** Render this photo/page in pure black & white monochrome */
  isBlackAndWhite?: boolean;
}

export interface HandPreset {
  id: HandTypeId;
  nameEn: string;
  nameMy: string;
  tagEn: string;
  tagMy: string;
  imageUrl: string;
  /** Relative natural hand proportion multiplier (baby hands are smaller than adult man's hand) */
  scaleFactor: number;
  /** Default wrist orientation offset in radians */
  baseAngleOffset: number;
}

export interface DeskPreset {
  id: DeskId;
  nameEn: string;
  nameMy: string;
  subtitleEn: string;
  subtitleMy: string;
  imageUrl: string;
  fallbackGradient: string;
  ambientLightColor: string;
  bezelColor: string;
}

export interface VideoSettings {
  handType: HandTypeId;
  displayMode: DisplayMode;
  deskId: DeskId;
  swipeStyle: SwipeStyle;
  aspectRatio: AspectRatio;
  photoFit: PhotoFit;
  secondsPerPhoto: number;
  titleText: string;
  enableAudio: boolean;
  enableHearts: boolean;
  /** Independent forearm/arm length multiplier (0.70 to 1.60) */
  armLength: number;
  /** Independent hand & finger scale multiplier (0.75 to 1.35) */
  handScale: number;
  /** Uploaded custom tabletop background image blob URL */
  customDeskUrl: string | null;
  /** Custom text rendered on the tabletop background surface */
  deskText: string;
  /** Desk text font size in px at 720p reference (16 to 72) */
  deskTextSize: number;
  /** Desk text hex color */
  deskTextColor: string;
  /** Desk text horizontal position as canvas width percentage (4 to 96) */
  deskTextX: number;
  /** Desk text vertical position as canvas height percentage (4 to 96) */
  deskTextY: number;
  /** Book page aspect mode: 'auto' locks page exact aspect ratio to uploaded image */
  bookPageAspect: BookPageAspect;
  /** Overall hardcover book scale multiplier (0.65 to 1.15) */
  bookScale: number;
  /** Custom book width fine-tune multiplier (0.70 to 1.30) */
  bookWidthScale: number;
  /** Custom book height fine-tune multiplier (0.70 to 1.30) */
  bookHeightScale: number;
  /** Hardcover book design style */
  bookCoverStyle: BookCoverStyle;
  /** Hardcover board color hex */
  bookCoverColor: string;
  /** Hardcover outer border thickness in px (0 to 22) */
  bookBorderWidth: number;
  /** Automatically add a pure Black & White page whenever an image is uploaded in Book mode */
  bookAutoBwPage: boolean;
}

export interface ExportResult {
  url: string;
  blob: Blob;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  durationSec: number;
}

export const HAND_PRESETS: HandPreset[] = [
  {
    id: 'man',
    nameEn: 'Man',
    nameMy: 'အမျိုးသား',
    tagEn: 'Full forearm · Rolled navy cuff',
    tagMy: 'လူကြီးအမျိုးသား လက်မောင်းအပြည့်',
    imageUrl: '/src/assets/images/arm_man_full_1795736546683.jpg',
    scaleFactor: 1.08,
    baseAngleOffset: 0,
  },
  {
    id: 'woman',
    nameEn: 'Woman',
    nameMy: 'အမျိုးသမီး',
    tagEn: 'Full forearm · Cream knit cuff',
    tagMy: 'သဘာဝအမျိုးသမီး လက်မောင်းအပြည့်',
    imageUrl: '/src/assets/images/arm_woman_full_1795736547900.jpg',
    scaleFactor: 1.0,
    baseAngleOffset: 0,
  },
  {
    id: 'lady',
    nameEn: 'Lady',
    nameMy: 'လေဒီ',
    tagEn: 'Gold bracelet · Silk rolled cuff',
    tagMy: 'ရွှေလက်ကောက်နှင့် လက်မောင်းအပြည့်',
    imageUrl: '/src/assets/images/arm_lady_full_1795736547972.jpg',
    scaleFactor: 0.98,
    baseAngleOffset: 0,
  },
  {
    id: 'baby_girl',
    nameEn: 'Baby Girl',
    nameMy: 'ကလေးမလေး',
    tagEn: 'Chubby forearm · Pink knit cuff',
    tagMy: 'ကလေးမလေး လက်မောင်းအပြည့်',
    imageUrl: '/src/assets/images/arm_baby_girl_dorsal_1795742692389.jpg',
    scaleFactor: 0.88,
    baseAngleOffset: 0,
  },
  {
    id: 'baby_boy',
    nameEn: 'Baby Boy',
    nameMy: 'ကလေးလေး',
    tagEn: 'Chubby forearm · Blue knit cuff',
    tagMy: 'ကလေးလေး လက်မောင်းအပြည့်',
    imageUrl: '/src/assets/images/arm_baby_boy_dorsal_1795742692435.jpg',
    scaleFactor: 0.88,
    baseAngleOffset: 0,
  },
  {
    id: 'cartoon_3d',
    nameEn: '3D Cartoon',
    nameMy: '3D ကာတွန်း',
    tagEn: 'Full 3D arm · Coral cuff',
    tagMy: '3D ကာတွန်း လက်မောင်းအပြည့်',
    imageUrl: '/src/assets/images/arm_cartoon_3d_dorsal_1795742693276.jpg',
    scaleFactor: 0.94,
    baseAngleOffset: 0,
  },
];

export const DESK_PRESETS: DeskPreset[] = [
  {
    id: 'oak',
    nameEn: 'Sunlit Oak',
    nameMy: 'နေရောင်ထိုး သစ်သားခုံ',
    subtitleEn: 'Warm morning window light',
    subtitleMy: 'မနက်ခင်းနေရောင် သစ်သား',
    imageUrl: '/src/assets/images/desk_warm_oak_1795714642138.jpg',
    fallbackGradient: 'linear-gradient(160deg, #C79F73 0%, #9E744C 100%)',
    ambientLightColor: 'rgba(255, 242, 210, 0.28)',
    bezelColor: '#191716',
  },
  {
    id: 'walnut',
    nameEn: 'Evening Walnut',
    nameMy: 'ညနေခင်း မီးအိမ်စားပွဲ',
    subtitleEn: 'Cozy amber bedside lamp',
    subtitleMy: 'နွေးထွေးသော မီးအိမ်အလင်း',
    imageUrl: '/src/assets/images/desk_evening_walnut_1795714642210.jpg',
    fallbackGradient: 'linear-gradient(160deg, #543722 0%, #2C1A0E 100%)',
    ambientLightColor: 'rgba(255, 198, 128, 0.24)',
    bezelColor: '#141110',
  },
  {
    id: 'linen',
    nameEn: 'Studio Linen',
    nameMy: 'စတူဒီယို လင်နင်ခင်း',
    subtitleEn: 'Minimal gallery daylight',
    subtitleMy: 'သန့်ရှင်းသော လင်နင်အခင်း',
    imageUrl: '/src/assets/images/desk_linen_stone_1795714643133.jpg',
    fallbackGradient: 'linear-gradient(160deg, #DCD8CE 0%, #C6C1B6 100%)',
    ambientLightColor: 'rgba(255, 255, 255, 0.30)',
    bezelColor: '#1C1C1E',
  },
];

export const SAMPLE_PHOTOS: PhotoItem[] = [
  {
    id: 'sample-1',
    url: '/src/assets/images/sample_memory_beach_1795713433700.jpg',
    name: 'Sunset Beach Walk',
    caption: 'Golden evening by the sea',
    liked: true,
    isSample: true,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
  },
  {
    id: 'sample-2',
    url: '/src/assets/images/sample_memory_cake_1795713434596.jpg',
    name: 'Birthday Candles',
    caption: 'Make a wish together',
    liked: false,
    isSample: true,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
  },
  {
    id: 'sample-3',
    url: '/src/assets/images/sample_memory_puppy_1795713435267.jpg',
    name: 'Meadow Puppy',
    caption: 'Sunny afternoon friend',
    liked: true,
    isSample: true,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
  },
];

export const CANVAS_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 960, height: 960 },
  '16:9': { width: 1280, height: 720 },
};

export const VOICE_PRESETS: VoicePreset[] = [
  // Burmese Female (မိန်းကလေးအသံ)
  {
    id: 'my-female-warm',
    language: 'my',
    gender: 'female',
    nameMy: 'မိန်းကလေး · ကြည်လင်နွေးထွေး',
    nameEn: 'Burmese Female · Warm Clear',
    tagMy: 'Movie Recap ဇာတ်ကြောင်းပြော (မိန်းကလေး)',
    tagEn: 'Clear Burmese female recap narrator',
  },
  {
    id: 'my-female-dramatic',
    language: 'my',
    gender: 'female',
    nameMy: 'မိန်းကလေး · ရုပ်ရှင်ဇာတ်ကြောင်း',
    nameEn: 'Burmese Female · Expressive',
    tagMy: 'စိတ်ခံစားမှုအပြည့် ဇာတ်ကြောင်းပြော',
    tagEn: 'Expressive cinematic storyteller',
  },
  // Burmese Male (ယောကျာ်းလေးအသံ)
  {
    id: 'my-male-deep',
    language: 'my',
    gender: 'male',
    nameMy: 'ယောကျာ်းလေး · Movie Recap အသံနက်',
    nameEn: 'Burmese Male · Deep Recap',
    tagMy: 'ရုပ်ရှင်သုံးသပ်ချက် အသံဩဇာပြည့်',
    tagEn: 'Deep cinema movie-recap narrator',
  },
  {
    id: 'my-male-calm',
    language: 'my',
    gender: 'male',
    nameMy: 'ယောကျာ်းလေး · ငြိမ့်ညောင်းဇာတ်ကြောင်း',
    nameEn: 'Burmese Male · Smooth Calm',
    tagMy: 'အေးဆေးတည်ငြိမ်သော ဇာတ်ကြောင်းပြော',
    tagEn: 'Smooth warm baritone storyteller',
  },
  {
    id: 'my-male-lively',
    language: 'my',
    gender: 'male',
    nameMy: 'ယောကျာ်းလေး · သွက်လက်တက်ကြွ',
    nameEn: 'Burmese Male · Energetic',
    tagMy: 'TikTok / Reels သွက်လက် Recap အသံ',
    tagEn: 'Fast-paced short-video recap voice',
  },
  // English Female
  {
    id: 'en-female-recap',
    language: 'en',
    gender: 'female',
    nameMy: 'English မိန်းကလေး · Crisp Recap',
    nameEn: 'Female · Crisp Movie Recap',
    tagMy: 'ကြည်လင်ပြတ်သားသော English မိန်းကလေးအသံ',
    tagEn: 'Classic clear English movie-recap host',
  },
  {
    id: 'en-female-cinematic',
    language: 'en',
    gender: 'female',
    nameMy: 'English မိန်းကလေး · Warm Story',
    nameEn: 'Female · Warm Cinematic',
    tagMy: 'နွေးထွေးစိတ်ခံစားမှုပါ English မိန်းကလေးအသံ',
    tagEn: 'Warm emotive cinema storyteller',
  },
  // English Male
  {
    id: 'en-male-recap',
    language: 'en',
    gender: 'male',
    nameMy: 'English ယောကျာ်းလေး · Deep Recap',
    nameEn: 'Male · Deep Movie Recap',
    tagMy: 'အသံနက် English Movie Recap ဇာတ်ကြောင်းပြော',
    tagEn: 'Deep authoritative trailer-style recap',
  },
  {
    id: 'en-male-narrator',
    language: 'en',
    gender: 'male',
    nameMy: 'English ယောကျာ်းလေး · Smooth Narrator',
    nameEn: 'Male · Smooth Narrator',
    tagMy: 'ငြိမ့်ညောင်းသော English ယောကျာ်းလေးအသံ',
    tagEn: 'Composed documentary narrator',
  },
  {
    id: 'en-male-energetic',
    language: 'en',
    gender: 'male',
    nameMy: 'English ယောကျာ်းလေး · Fast Recap',
    nameEn: 'Male · Fast-Paced Recap',
    tagMy: 'သွက်လက်တက်ကြွသော English Shorts အသံ',
    tagEn: 'Upbeat punchy short-form recap',
  },
];

export const UI_COPY = {
  my: {
    navStudio: 'စတူဒီယို',
    navVideoMaker: 'Video Maker',
    navVoiceover: 'အသံထည့်ရန်',
    navAudioRoom: 'Audio Room',
    navPhotos: 'ဓာတ်ပုံများ',
    navStyle: 'လက်နှင့်ပုံစံ',
    navExport: 'ဗီဒီယိုထုတ်ရန်',
    exportCta: 'ဗီဒီယိုထုတ်မည်',
    heroTitle: 'ဓာတ်ပုံများကို လူအစစ်လက်မောင်းအပြည့်ဖြင့် ပွတ်ဆွဲ၊ စာအုပ်လှန်၊ စာရွက်လိပ်ဆွဲကြည့်သည့် ဗီဒီယို ဖန်တီးပါ',
    heroSubtitle: 'လက်မောင်းအထိအရှည်အပြည့် လက်အမျိုးအစား ၆ မျိုးနှင့် custom + / - လက်အရှည်အတို ချိန်ညှိစနစ်ဖြင့် တကယ့်လူအစစ်ကဲ့သို့ ဖန်တီးနိုင်ပါသည်။',
    resetDemo: 'နမူနာပြန်ယူမည်',
    photosSectionTitle: '01. ဓာတ်ပုံနှင့် PDF ဖိုင်များ ထည့်သွင်းပါ',
    uploadTitle: 'ဓာတ်ပုံများ သို့မဟုတ် PDF ဖိုင်ကို ဆွဲထည့်ပါ / ရွေးချယ်ပါ',
    uploadHint: 'JPG, PNG, WebP, PDF · ဓာတ်ပုံများနှင့် PDF စာမျက်နှာများကို Tablet နှင့် စာအုပ်ပေါ်တင်နိုင်သည်',
    browseFiles: 'ဓာတ်ပုံ / PDF ရွေးမည်',
    sampleNotice: 'လက်ရှိတွင် နမူနာဓာတ်ပုံ ၃ ပုံဖြင့် ပြသထားပါသည်။ သင့်ဓာတ်ပုံ သို့မဟုတ် PDF ဖိုင်တင်လိုက်သည်နှင့် အလိုအလျောက် အစားထိုးပေးပါမည်။',
    addMorePhotos: 'ပုံထပ်ထည့်',
    uploadPdfBtn: 'PDF တင်မည်',
    pdfImportingLabel: 'PDF ဖိုင်မှ စာမျက်နှာပုံများ ထုတ်ယူနေပါသည်...',
    pdfImportError: 'PDF ဖိုင်ဖတ်ရာတွင် အခက်အခဲရှိပါသည်။ စကားဝှက်မပါသော အခြား PDF ဖိုင်ဖြင့် ထပ်မံစမ်းသပ်ပါ။',
    pdfTruncatedNotice: 'PDF စာမျက်နှာများစွာပါဝင်သောကြောင့် ရှေ့ဆုံး စာမျက်နှာ ၃၀ ကို ထုတ်ယူပေးထားပါသည်။',
    clearAll: 'အားလုံးဖျက်မည်',
    captionPlaceholder: 'အမှတ်တရစာသား (မထည့်လည်းရသည်)...',
    heartToggleTitle: 'ဒီပုံမှာ အသည်းပုံလေး နှိပ်ပြမည်',
    styleSectionTitle: '02. လက်မောင်းအမျိုးအစားနှင့် ကြည့်ရှုပုံစံ ရွေးချယ်ပါ',
    handTypeLabel: 'လက်မောင်းအမျိုးအစား (Hand & Full Arm)',
    armProportionsTitle: 'လက်မောင်းအရှည်နှင့် လက်အရွယ်အစား ချိန်ညှိရန်',
    armLengthLabel: 'လက်မောင်းအရှည် (Arm Length)',
    armLengthHint: 'လက်ချောင်းများပုံစံမပျက်ဘဲ လက်မောင်းအရှည်အတိုကိုသာ ချိန်ညှိပေးသည်',
    handSizeLabel: 'လက်အရွယ်အစား (Hand Size)',
    handSizeHint: 'လက်နှင့်လက်ချောင်းတစ်ခုလုံး၏ အရွယ်အစားကို ချိန်ညှိပေးသည်',
    resetProportions: '100% ပြန်ထားမည်',
    displayModeLabel: 'ဓာတ်ပုံကြည့်ရှုပုံစံ (Custom Format)',
    modeTablet: 'တက်ဘလက် ပွတ်ဆွဲ',
    modeTabletDesc: 'မှန်သားပြင်ပေါ် လက်ဖြင့်ပွတ်ဆွဲ',
    modeBook: 'စာအုပ်တစ်ရွက်ချင်းလှန်',
    modeBookDesc: 'စာအုပ်စာမျက်နှာ တစ်ရွက်ချင်းလှန်ဖတ်',
    modeScroll: 'စာရွက်လိပ်ကြီး ဆွဲလှန်',
    modeScrollDesc: 'သစ်သားတံ စာရွက်လိပ်ကြီးကို ဆွဲဖွင့်ကြည့်',
    deskLabel: 'စားပွဲနောက်ခံမျက်နှာပြင်',
    swipeStyleLabel: 'တက်ဘလက် ပွတ်ဆွဲပုံစံ',
    swipeSlide: 'ညင်သာစွာဆွဲ',
    swipePolaroid: 'ပိုလာရွိုက်ကတ်',
    swipeFlip: 'အယ်လ်ဘမ်လှန်',
    aspectRatioLabel: 'ဗီဒီယိုအချိုးအစား',
    durationLabel: 'တစ်ပုံကြာချိန်',
    photoFitLabel: 'ဓာတ်ပုံချိန်ညှိပုံ',
    fitCover: 'ဘောင်အပြည့်',
    fitContain: 'ပုံအပြည့်ပြ',
    titleOverlayLabel: 'အဖွင့်ခေါင်းစဉ် / စာအုပ်ခေါင်းစဉ်',
    titlePlaceholder: 'ဥပမာ - အမှတ်တရလေးများ',
    audioLabel: 'နောက်ခံသံစဉ်နှင့် သဘာဝလှုပ်ရှားသံ',
    audioDesc: 'Music-box သံစဉ်နှင့် ပွတ်ဆွဲသံ / စာရွက်လှန်သံ ထည့်မည်',
    heartsLabel: 'အသည်းပုံ နှိပ်ပြသည့် Animation',
    heartsDesc: 'တက်ဘလက်ပုံစံတွင် နှစ်သက်သည့်ပုံများ၌ နှိပ်ပြမည်',
    previewTitle: 'အစမ်းကြည့်ရှုရန် (Hand & Full Arm)',
    play: 'ဖွင့်မည်',
    pause: 'ခဏရပ်',
    restart: 'အစမှပြန်ဖွင့်',
    soundOn: 'အသံဖွင့်ထားသည်',
    soundOff: 'အသံပိတ်ထားသည်',
    exportPanelTitle: 'ဗီဒီယိုအတို ထုတ်ယူရန်',
    exportButton: 'ဗီဒီယိုအတို ထုတ်ယူမည်',
    exportingLabel: 'ဗီဒီယို ဖန်တီးနေပါသည်...',
    cancelExport: 'ရပ်တန့်မည်',
    downloadVideo: 'ဗီဒီယို ဒေါင်းလုဒ်ဆွဲမည်',
    exportReady: 'ဗီဒီယို အသင့်ဖြစ်ပါပြီ',
    exportError: 'ဗီဒီယိုထုတ်ရာတွင် အခက်အခဲရှိပါသည်။ ကျေးဇူးပြု၍ ထပ်မံကြိုးစားပါ။',
    needPhotos: 'ဗီဒီယိုဖန်တီးရန် အနည်းဆုံး ဓာတ်ပုံ ၁ ပုံ ထည့်ပေးပါ။',
    photosUnit: 'ပုံ',
    secondsUnit: 'စက္ကန့်',
    modePlayCanvas: 'ဖွင့်ကြည့်',
    modeDragPhoto: 'ပုံဆွဲရွှေ့',
    modeDragText: 'စာဆွဲရွှေ့',
    dragPhotoHint: 'Preview မျက်နှာပြင်ပေါ်တွင် လက်ဖြင့်ဖိဆွဲပြီး ဓာတ်ပုံနေရာချိန်ညှိပါ',
    dragTextHint: 'Preview မျက်နှာပြင်ပေါ်တွင် လက်ဖြင့်ဖိဆွဲပြီး စာသားနေရာချိန်ညှိပါ',
    photoAdjustTitle: 'ဓာတ်ပုံအရွယ်အစားနှင့် နေရာချိန်ညှိရန် (Tablet / Book / Scroll)',
    photoSizeLabel: 'ဓာတ်ပုံအရွယ်အစား (Size)',
    photoPosXLabel: 'ဘယ် / ညာ နေရာ (X)',
    photoPosYLabel: 'အပေါ် / အောက် နေရာ (Y)',
    resetPhotoTransform: 'မူလအတိုင်း',
    applyToAllPhotos: 'ပုံအားလုံးသို့ထည့်မည်',
    dragOnCanvasBtn: 'လက်ဖြင့်ဆွဲချိန်မည်',
    customDeskTitle: 'စိတ်ကြိုက်နောက်ခံပုံ',
    customDeskSub: 'မိမိပုံတင်၍ နောက်ခံထားမည်',
    uploadDeskBtn: 'နောက်ခံပုံတင်မည်',
    replaceDeskBtn: 'ပုံပြောင်းမည်',
    removeDeskBtn: 'ဖျက်မည်',
    deskTextTitle: 'စားပွဲနောက်ခံပေါ် စာသားထည့်ရန် (Desk Text)',
    deskTextPlaceholder: 'စားပွဲနောက်ခံမျက်နှာပြင်ပေါ် ပြသလိုသော စာသားရေးပါ...',
    deskTextSizeLabel: 'စာသားအရွယ်အစား (Text Size)',
    deskTextColorLabel: 'စာသားအရောင် (Text Color)',
    deskTextPosXLabel: 'စာသား ဘယ် / ညာ (X)',
    deskTextPosYLabel: 'စာသား အပေါ် / အောက် (Y)',
    resetDeskText: 'နေရာပြန်ထားမည်',
    bookDesignTitle: 'စာအုပ်အရွယ်အစားနှင့် ဒီဇိုင်းချိန်ညှိရန် (Custom Book)',
    bookPageAspectLabel: 'စာမျက်နှာအချိုး (Image Exact Fit)',
    bookAspectAuto: 'ပုံအတိအကျ (Auto)',
    bookAspectPortrait: 'ဒေါင်လိုက် 3:4',
    bookAspectSquare: 'စတုရန်း 1:1',
    bookAspectLandscape: 'အလျားလိုက် 4:3',
    bookCoverStyleLabel: 'စာအုပ်အဖုံးဒီဇိုင်း (Cover Design)',
    bookStyleClassic: 'ဂန္ထဝင်ရွှေဘောင်',
    bookStyleLinen: 'လင်နင်ချည်သား',
    bookStyleRoyal: 'တော်ဝင်ထောင့်ကွပ်',
    bookStyleFrameless: 'ဘောင်မဲ့အပြည့်',
    bookCoverColorLabel: 'စာအုပ်အဖုံးအရောင်',
    bookScaleLabel: 'စာအုပ်အရွယ်အစား (Size)',
    bookWidthLabel: 'စာအုပ်အကျယ် (Width)',
    bookHeightLabel: 'စာအုပ်အမြင့် (Height)',
    bookBorderLabel: 'အဖုံးဘောင်အထူ (Border)',
    resetBookDesign: 'မူလအတိုင်းပြန်ထားမည်',
    bookAutoBwLabel: 'ဓာတ်ပုံတင်လျှင် အဖြူအမည်းစာမျက်နှာ Auto ထည့်မည်',
    bookAutoBwDesc: 'စာအုပ်တွင် ပုံတစ်ပုံတင်တိုင်း Black & White Only စာမျက်နှာတစ်ခု အလိုအလျောက်ပေါင်းထည့်ပေးမည်',
    bwToggleTitle: 'အဖြူအမည်း (Black & White) ပြောင်းမည်',
    addVoiceoverCta: 'ဗီဒီယိုတွင် Movie Recap အသံထည့်မည်',
    voPageTitle: 'Movie Recap အသံထည့် စတူဒီယို',
    voPageSubtitle: 'ထုတ်ယူထားသော ဗီဒီယိုပေါ်တွင် မြန်မာ (မိန်းကလေး / ယောကျာ်းလေး) နှင့် English Movie Recap အသံများ ဖန်တီးထည့်သွင်းပြီး ဗီဒီယိုကြာချိန်နှင့် အတိအကျ ချိန်ညှိနိုင်ပါသည်။',
    voBackToStudio: 'စတူဒီယိုသို့ ပြန်သွားမည်',
    voNoVideoTitle: 'အသံထည့်ရန် ဗီဒီယို မရွေးရသေးပါ',
    voNoVideoDesc: 'စတူဒီယိုရှိ လက်ရှိဗီဒီယိုကို တိုက်ရိုက်ထုတ်ယူအသုံးပြုနိုင်သလို စက်ထဲမှ ဗီဒီယိုဖိုင်ကိုလည်း တင်နိုင်ပါသည်။',
    voRenderFromStudio: 'စတူဒီယိုဗီဒီယို ထုတ်ယူထည့်မည်',
    voUploadVideoBtn: 'ဗီဒီယိုဖိုင် တင်မည်',
    voReplaceVideoBtn: 'ဗီဒီယိုပြောင်းမည်',
    voVoiceLangLabel: 'အသံဘာသာစကား (Voice Language)',
    voLangMy: 'မြန်မာအသံ (Burmese)',
    voLangEn: 'English အသံ (English)',
    voGenderAll: 'အားလုံး',
    voGenderFemale: 'မိန်းကလေးအသံ',
    voGenderMale: 'ယောကျာ်းလေးအသံ',
    voToneLabel: 'Movie Recap ပြောဟန် (Style)',
    voToneRecap: 'Movie Recap',
    voToneEmotional: 'စိတ်ခံစားမှု',
    voToneSuspense: 'သည်းထိတ်ရင်ဖို',
    voToneCasual: 'ပေါ့ပေါ့ပါးပါး',
    voScriptSectionTitle: '01. Movie Recap ဇာတ်ကြောင်းစာသားနှင့် အသံရွေးချယ်ရန်',
    voScriptLabel: 'အသံဖတ်မည့် ဇာတ်ကြောင်းစာသား (Narration Script)',
    voScriptPlaceholderMy: 'ဥပမာ - ဒီနေ့မှာတော့ မမေ့နိုင်စရာ အမှတ်တရလေးတွေကို တစ်ပုံချင်းစီ ပြန်လည်ကြည့်ရှုရင်း ရင်ထဲနွေးထွေးသွားစေမယ့် ဇာတ်လမ်းလေးကို ပြောပြပေးသွားမှာပါ...',
    voScriptPlaceholderEn: 'e.g. Today we look back at the unforgettable moments captured in every frame, where a simple memory turns into a story worth keeping forever...',
    voAutoWriteBtn: 'Recap စာသား အလိုအလျောက်ရေးမည်',
    voWritingScript: 'စာသားရေးနေပါသည်...',
    voGenerateVoiceBtn: 'Movie Recap အသံ ဖန်တီးမည်',
    voGeneratingVoice: 'အသံဖန်တီးနေပါသည်...',
    voUploadAudioBtn: 'မိမိအသံဖိုင် တင်မည်',
    voSyncSectionTitle: '02. အသံကြာချိန်နှင့် ဗီဒီယိုကြာချိန် ချိန်ညှိရန်',
    voVideoDurationLabel: 'ဗီဒီယိုကြာချိန်',
    voAudioRawLabel: 'မူရင်းအသံကြာချိန်',
    voAudioSyncedLabel: 'ချိန်ညှိပြီး အသံကြာချိန်',
    voAutoFitBtn: 'ဗီဒီယိုအချိန်နှင့် အတိအကျချိန်ညှိမည် (Auto Fit)',
    voSpeedLabel: 'အသံအမြန်နှုန်း (Speed · အသံသြဇာမပြောင်း)',
    voOffsetLabel: 'အသံစတင်မည့်အချိန် (Start Delay)',
    voVoiceVolLabel: 'Recap အသံအတိုးအကျယ်',
    voVideoVolLabel: 'မူရင်းဗီဒီယိုအသံ',
    voResetSyncBtn: 'မူလအတိုင်း',
    voSyncMatched: 'ဗီဒီယိုကြာချိန်နှင့် အတိအကျကိုက်ညီပါပြီ',
    voSyncLonger: 'အသံက ဗီဒီယိုထက် ပိုရှည်နေပါသည် — Auto Fit နှိပ်၍ ချိန်ညှိပါ',
    voSyncShorter: 'အသံက ဗီဒီယိုထက် တိုနေပါသည် — Speed သို့မဟုတ် Delay ချိန်ညှိနိုင်သည်',
    voTrackVideo: 'ဗီဒီယို (Video)',
    voTrackAudio: 'Recap အသံ (Voice)',
    voPreviewTitle: 'အသံနှင့်ဗီဒီယို တွဲဖက်အစမ်းကြည့်ရန်',
    voMergeBtn: 'အသံထည့်ပြီး ဗီဒီယိုအသစ် ထုတ်ယူမည်',
    voMergingLabel: 'ဗီဒီယိုနှင့် Movie Recap အသံ ပေါင်းစပ်နေပါသည်...',
    voMergedReady: 'အသံထည့်ပြီး ဗီဒီယို အသင့်ဖြစ်ပါပြီ',
    voDownloadFinal: 'အသံပါ ဗီဒီယို ဒေါင်းလုဒ်ဆွဲမည်',
    voDownloadAudioOnly: 'အသံဖိုင်သီးသန့် (.wav)',
    voSaveToRoomBtn: 'Audio Room တွင် သိမ်းမည်',
    voSavedToRoom: 'Audio Room တွင် သိမ်းပြီးပါပြီ',
    voOpenAudioRoom: 'Audio Room ဖွင့်ကြည့်မည်',
    voPickFromRoomBtn: 'Audio Room မှ ရွေးသုံးမည်',
    voClipTitlePlaceholder: 'သိမ်းဆည်းမည့် အသံခေါင်းစဉ်...',
    voActiveAudioReady: 'အသံဖိုင် အသင့်ဖြစ်ပါပြီ',
    arPageTitle: 'Audio Room · အသံသိမ်းဆည်းခန်း',
    arPageSubtitle: 'AI ဖြင့် ဖန်တီးထားသော Movie Recap အသံများနှင့် တင်ထားသော အသံဖိုင်များကို လုံခြုံစွာ သိမ်းဆည်းထားပြီး အသံထည့်ရန် စာမျက်နှာတွင် အချိန်မရွေး ပြန်လည်အသုံးပြုနိုင်ပါသည်။',
    arGoToVoiceover: 'အသံထည့်ရန် စာမျက်နှာ',
    arUploadAudioBtn: 'အသံဖိုင် တိုက်ရိုက်သိမ်းမည်',
    arSearchPlaceholder: 'အသံခေါင်းစဉ် သို့မဟုတ် ဇာတ်ကြောင်းစာသား ရှာဖွေပါ...',
    arFilterAll: 'အားလုံး',
    arFilterMy: 'မြန်မာ',
    arFilterEn: 'English',
    arFilterFemale: 'မိန်းကလေး',
    arFilterMale: 'ယောကျာ်းလေး',
    arUseInVoiceover: 'အသံထည့်ရန်တွင် ပြန်သုံးမည်',
    arRenameTitle: 'အမည်ပြောင်းမည်',
    arSaveRename: 'သိမ်းမည်',
    arDeleteClip: 'ဖျက်မည်',
    arClipsUnit: 'ဖိုင်',
    arEmptyTitle: 'Audio Room ထဲတွင် သိမ်းထားသော အသံမရှိသေးပါ',
    arEmptyDesc: 'အသံထည့်ရန် စာမျက်နှာတွင် AI Movie Recap အသံဖန်တီးပြီး "Audio Room တွင် သိမ်းမည်" ကိုနှိပ်၍ သိမ်းဆည်းနိုင်သလို စက်ထဲမှ အသံဖိုင်ကိုလည်း တိုက်ရိုက်သိမ်းထားနိုင်ပါသည်။',
    arLoadedNotice: 'Audio Room မှ အသံကို အသံထည့်ရန် စာမျက်နှာသို့ ထည့်သွင်းပြီးပါပြီ',
    vmPageTitle: 'Video Maker · ဗီဒီယိုအတိုများ ပေါင်းဆက်ရန်',
    vmPageSubtitle: 'ဗီဒီယိုအတိုများကို Upload တင်ပြီး အစီအစဉ်ချကာ ဗီဒီယိုအရှည်တစ်ခုတည်းအဖြစ် ချောမွေ့စွာ ပြန်လည်ပေါင်းဆက် ထုတ်ယူနိုင်ပါသည်။',
    vmUploadSectionTitle: '01. ဗီဒီယိုအတိုများ ထည့်သွင်းပြီး အစီအစဉ်ချပါ',
    vmDropTitle: 'ဗီဒီယိုအတိုများကို ဆွဲထည့်ပါ သို့မဟုတ် ရွေးချယ်ပါ',
    vmDropHint: 'MP4, WebM, MOV · ဗီဒီယိုဖိုင်များစွာ တစ်ပြိုင်တည်း ရွေးချယ်တင်နိုင်သည်',
    vmChooseVideosBtn: 'ဗီဒီယိုများ ရွေးမည်',
    vmAddMoreVideosBtn: 'ဗီဒီယို ထပ်ထည့်မည်',
    vmImportStudioBtn: 'စတူဒီယိုဗီဒီယို ထည့်မည်',
    vmClipsUnit: 'ပုဒ်',
    vmSettingsTitle: '02. ဗီဒီယိုအရှည် ထုတ်ယူမည့် ပုံစံရွေးချယ်ရန်',
    vmAspectLabel: 'ဗီဒီယိုအချိုးအစား (Aspect Ratio)',
    vmAspectAuto: 'ပထမဗီဒီယိုအတိုင်း',
    vmFitLabel: 'ဗီဒီယိုဘောင်ချိန်ညှိပုံ',
    vmFitCover: 'ဘောင်အပြည့် (Fill)',
    vmFitContain: 'မူရင်းအပြည့် (Fit)',
    vmTransitionLabel: 'ဗီဒီယိုတစ်ပုဒ်နှင့်တစ်ပုဒ် ဆက်ပုံ (Transition)',
    vmTransCut: 'တိုက်ရိုက်ဆက် (Cut)',
    vmTransCrossfade: 'ညင်သာစွာကူး (Crossfade)',
    vmTransFadeBlack: 'အမည်းမှိန်ကူး (Fade)',
    vmPreviewTitle: 'ပေါင်းဆက်ထားသော ဗီဒီယို အစမ်းကြည့်ရန်',
    vmMergeCta: 'ဗီဒီယိုတစ်ခုတည်းအဖြစ် ပေါင်းဆက်ထုတ်ယူမည်',
    vmMergingLabel: 'ဗီဒီယိုအတိုများ ပေါင်းဆက်နေပါသည်...',
    vmMergedReady: 'ပေါင်းဆက်ပြီး ဗီဒီယိုအရှည် အသင့်ဖြစ်ပါပြီ',
    vmDownloadMerged: 'ပေါင်းဆက်ပြီး ဗီဒီယို ဒေါင်းလုဒ်ဆွဲမည်',
    vmSendToVoiceover: 'ဒီဗီဒီယိုတွင် Movie Recap အသံထည့်မည်',
    vmTrimStart: 'အစဖြတ်',
    vmTrimEnd: 'အဆုံးဖြတ်',
    vmSpeed: 'အမြန်နှုန်း',
    vmMuted: 'အသံပိတ်',
    vmAudioOn: 'အသံဖွင့်',
    vmNeedVideos: 'ပေါင်းဆက်ရန် ဗီဒီယိုအတို အနည်းဆုံး ၁ ပုဒ် တင်ပေးပါ။',
    vmLoadingClips: 'ဗီဒီယိုဖိုင်များ စစ်ဆေးဖတ်ရှုနေပါသည်...',
  },
  en: {
    navStudio: 'Studio',
    navVideoMaker: 'Video Maker',
    navVoiceover: 'Voiceover',
    navAudioRoom: 'Audio Room',
    navPhotos: 'Photos',
    navStyle: 'Arms & Style',
    navExport: 'Export',
    exportCta: 'Export Video',
    heroTitle: 'Animate Your Photos With Full-Length Realistic Arms on Tablet, Book, or Scroll',
    heroSubtitle: 'Choose from 6 full-forearm hand styles with custom + / - arm length and hand size controls for natural, grounded human motion.',
    resetDemo: 'Load Demo',
    photosSectionTitle: '01. Upload Photos or PDF',
    uploadTitle: 'Drop photos or a PDF file here, or click to browse',
    uploadHint: 'JPG, PNG, WebP, PDF · Extracts PDF pages for Tablet, Book & Scroll',
    browseFiles: 'Choose Photos / PDF',
    sampleNotice: 'Previewing 3 sample memories. Uploading your own photos or PDF replaces them automatically.',
    addMorePhotos: 'Add Photos',
    uploadPdfBtn: 'Upload PDF',
    pdfImportingLabel: 'Extracting pages from PDF...',
    pdfImportError: 'Could not read this PDF file. Please try an unprotected PDF.',
    pdfTruncatedNotice: 'Imported the first 30 pages from your PDF.',
    clearAll: 'Clear All',
    captionPlaceholder: 'Optional memory caption...',
    heartToggleTitle: 'Tap heart reaction on this photo',
    styleSectionTitle: '02. Full Arm Style & Viewing Format',
    handTypeLabel: 'Full Arm Style (Hand to Upper Arm)',
    armProportionsTitle: 'Arm Length & Hand Size',
    armLengthLabel: 'Arm Length',
    armLengthHint: 'Extends or shortens only the forearm without stretching fingers',
    handSizeLabel: 'Hand Size',
    handSizeHint: 'Scales overall hand and arm proportions uniformly',
    resetProportions: 'Reset 100%',
    displayModeLabel: 'Viewing Format (Custom Style)',
    modeTablet: 'Tablet Swipe',
    modeTabletDesc: 'Natural finger swipe across glass tablet',
    modeBook: 'Book Page-Turn',
    modeBookDesc: 'Flip through hardcover album pages one by one',
    modeScroll: 'Scroll Unroll',
    modeScrollDesc: 'Pull open a wooden-roller parchment scroll',
    deskLabel: 'Tabletop Surface',
    swipeStyleLabel: 'Tablet Swipe Motion',
    swipeSlide: 'Smooth Slide',
    swipePolaroid: 'Polaroid Toss',
    swipeFlip: 'Album Flip',
    aspectRatioLabel: 'Video Aspect Ratio',
    durationLabel: 'Seconds per Photo',
    photoFitLabel: 'Image Framing',
    fitCover: 'Fill Frame',
    fitContain: 'Fit Whole Photo',
    titleOverlayLabel: 'Opening / Book Cover Title',
    titlePlaceholder: 'e.g. Our Sweet Moments',
    audioLabel: 'Gentle Lullaby & Tactile Foley',
    audioDesc: 'Music-box melody plus realistic swipe, page-flip, or scroll sound',
    heartsLabel: 'Tap-to-Heart Reactions',
    heartsDesc: 'Gently double-tap a heart on starred photos in Tablet mode',
    previewTitle: 'Live Preview (Full Arm)',
    play: 'Play',
    pause: 'Pause',
    restart: 'Restart',
    soundOn: 'Sound On',
    soundOff: 'Muted',
    exportPanelTitle: 'Export Short Video',
    exportButton: 'Generate & Export Video',
    exportingLabel: 'Rendering your short video...',
    cancelExport: 'Cancel',
    downloadVideo: 'Download Video',
    exportReady: 'Your short video is ready',
    exportError: 'Could not export video in this browser. Please try again.',
    needPhotos: 'Upload at least 1 photo to create your video.',
    photosUnit: 'photos',
    secondsUnit: 's',
    modePlayCanvas: 'Play',
    modeDragPhoto: 'Drag Photo',
    modeDragText: 'Drag Text',
    dragPhotoHint: 'Drag directly on the preview to reposition the active photo',
    dragTextHint: 'Drag directly on the preview to move your desk text anywhere',
    photoAdjustTitle: 'Active Photo Size & Position (Tablet / Book / Scroll)',
    photoSizeLabel: 'Photo Size',
    photoPosXLabel: 'Position X',
    photoPosYLabel: 'Position Y',
    resetPhotoTransform: 'Reset',
    applyToAllPhotos: 'Apply to All',
    dragOnCanvasBtn: 'Drag on Preview',
    customDeskTitle: 'Custom Background',
    customDeskSub: 'Upload your own tabletop image',
    uploadDeskBtn: 'Upload Image',
    replaceDeskBtn: 'Replace',
    removeDeskBtn: 'Remove',
    deskTextTitle: 'Tabletop Background Text',
    deskTextPlaceholder: 'Write text to display on the desk surface...',
    deskTextSizeLabel: 'Text Size',
    deskTextColorLabel: 'Text Color',
    deskTextPosXLabel: 'Text Position X',
    deskTextPosYLabel: 'Text Position Y',
    resetDeskText: 'Reset Position',
    bookDesignTitle: 'Custom Book Size & Cover Design',
    bookPageAspectLabel: 'Page Proportion (Exact Photo Fit)',
    bookAspectAuto: 'Exact Photo (Auto)',
    bookAspectPortrait: 'Portrait 3:4',
    bookAspectSquare: 'Square 1:1',
    bookAspectLandscape: 'Landscape 4:3',
    bookCoverStyleLabel: 'Hardcover Design Style',
    bookStyleClassic: 'Classic Gold',
    bookStyleLinen: 'Soft Linen',
    bookStyleRoyal: 'Royal Corners',
    bookStyleFrameless: 'Flush Frameless',
    bookCoverColorLabel: 'Cover Color',
    bookScaleLabel: 'Book Size',
    bookWidthLabel: 'Book Width',
    bookHeightLabel: 'Book Height',
    bookBorderLabel: 'Cover Border',
    resetBookDesign: 'Reset Book',
    bookAutoBwLabel: 'Auto-Add Black & White Page',
    bookAutoBwDesc: 'Automatically appends a pure Black & White page for every image uploaded in Book mode',
    bwToggleTitle: 'Toggle Black & White',
    addVoiceoverCta: 'Add Movie Recap Voiceover',
    voPageTitle: 'Movie Recap Voiceover Studio',
    voPageSubtitle: 'Generate natural Burmese (Female & Male) or English Movie Recap narration over your exported video and sync audio timing precisely to the video length.',
    voBackToStudio: 'Back to Video Studio',
    voNoVideoTitle: 'No video loaded yet',
    voNoVideoDesc: 'Render your current Studio sequence directly, or upload any video file from your device to add Movie Recap narration.',
    voRenderFromStudio: 'Render & Load Studio Video',
    voUploadVideoBtn: 'Upload Video File',
    voReplaceVideoBtn: 'Change Video',
    voVoiceLangLabel: 'Voice Language',
    voLangMy: 'Burmese (မြန်မာ)',
    voLangEn: 'English',
    voGenderAll: 'All',
    voGenderFemale: 'Female Voice',
    voGenderMale: 'Male Voice',
    voToneLabel: 'Movie Recap Delivery Style',
    voToneRecap: 'Movie Recap',
    voToneEmotional: 'Emotional',
    voToneSuspense: 'Suspense',
    voToneCasual: 'Casual',
    voScriptSectionTitle: '01. Movie Recap Script & Voice Selection',
    voScriptLabel: 'Narration Script',
    voScriptPlaceholderMy: 'Write your Burmese movie recap narration here, or click Auto-Write Script...',
    voScriptPlaceholderEn: 'Write your English movie recap narration here, or click Auto-Write Script...',
    voAutoWriteBtn: 'Auto-Write Recap Script',
    voWritingScript: 'Writing script...',
    voGenerateVoiceBtn: 'Generate Movie Recap Voice',
    voGeneratingVoice: 'Generating voiceover...',
    voUploadAudioBtn: 'Upload Audio File',
    voSyncSectionTitle: '02. Sync Audio Duration to Video Length',
    voVideoDurationLabel: 'Video Length',
    voAudioRawLabel: 'Original Voice',
    voAudioSyncedLabel: 'Synced Voice',
    voAutoFitBtn: 'Auto-Fit to Video Duration',
    voSpeedLabel: 'Playback Speed (Pitch Preserved)',
    voOffsetLabel: 'Voice Start Delay',
    voVoiceVolLabel: 'Voiceover Volume',
    voVideoVolLabel: 'Original Video Audio',
    voResetSyncBtn: 'Reset Sync',
    voSyncMatched: 'Voiceover matches video duration accurately',
    voSyncLonger: 'Voiceover is longer than video — click Auto-Fit to match cleanly',
    voSyncShorter: 'Voiceover ends before video — adjust speed or start delay if desired',
    voTrackVideo: 'Video Track',
    voTrackAudio: 'Recap Voice',
    voPreviewTitle: 'Synchronized Video + Voiceover Preview',
    voMergeBtn: 'Merge & Export Video With Voiceover',
    voMergingLabel: 'Merging video and Movie Recap voiceover...',
    voMergedReady: 'Your voiced video is ready',
    voDownloadFinal: 'Download Final Video',
    voDownloadAudioOnly: 'Voice Audio (.wav)',
    voSaveToRoomBtn: 'Save to Audio Room',
    voSavedToRoom: 'Saved in Audio Room',
    voOpenAudioRoom: 'Open Audio Room',
    voPickFromRoomBtn: 'Pick from Audio Room',
    voClipTitlePlaceholder: 'Title for saved audio clip...',
    voActiveAudioReady: 'Voiceover audio ready',
    arPageTitle: 'Audio Room · Saved Voice Library',
    arPageSubtitle: 'Keep your generated Movie Recap voiceovers and uploaded audio clips safely stored on this device, and load any clip back into the Voiceover studio anytime.',
    arGoToVoiceover: 'Voiceover Studio',
    arUploadAudioBtn: 'Save Audio File',
    arSearchPlaceholder: 'Search by clip title or narration script...',
    arFilterAll: 'All',
    arFilterMy: 'Burmese',
    arFilterEn: 'English',
    arFilterFemale: 'Female',
    arFilterMale: 'Male',
    arUseInVoiceover: 'Use in Voiceover',
    arRenameTitle: 'Rename',
    arSaveRename: 'Save',
    arDeleteClip: 'Delete',
    arClipsUnit: 'clips',
    arEmptyTitle: 'Your Audio Room is empty',
    arEmptyDesc: 'Generate a Movie Recap voice in the Voiceover studio and click Save to Audio Room, or upload an audio file directly here.',
    arLoadedNotice: 'Loaded saved clip from Audio Room into Voiceover Studio',
    vmPageTitle: 'Video Maker · Combine Short Videos',
    vmPageSubtitle: 'Upload multiple short video clips, arrange their order, trim or adjust speed, and join them seamlessly into one combined long video.',
    vmUploadSectionTitle: '01. Upload & Arrange Short Videos',
    vmDropTitle: 'Drop short video clips here, or click to browse',
    vmDropHint: 'MP4, WebM, MOV · Select multiple clips to join into one continuous video',
    vmChooseVideosBtn: 'Choose Videos',
    vmAddMoreVideosBtn: 'Add Videos',
    vmImportStudioBtn: 'Import Studio Video',
    vmClipsUnit: 'clips',
    vmSettingsTitle: '02. Combined Video Output Settings',
    vmAspectLabel: 'Output Aspect Ratio',
    vmAspectAuto: 'Match 1st Clip',
    vmFitLabel: 'Video Framing',
    vmFitCover: 'Fill Frame (Cover)',
    vmFitContain: 'Fit Whole Video',
    vmTransitionLabel: 'Clip-to-Clip Transition',
    vmTransCut: 'Direct Cut',
    vmTransCrossfade: 'Crossfade',
    vmTransFadeBlack: 'Fade Black',
    vmPreviewTitle: 'Combined Sequence Preview',
    vmMergeCta: 'Merge Into One Long Video',
    vmMergingLabel: 'Joining video clips together...',
    vmMergedReady: 'Your combined long video is ready',
    vmDownloadMerged: 'Download Combined Video',
    vmSendToVoiceover: 'Add Movie Recap Voiceover',
    vmTrimStart: 'Start',
    vmTrimEnd: 'End',
    vmSpeed: 'Speed',
    vmMuted: 'Muted',
    vmAudioOn: 'Sound',
    vmNeedVideos: 'Upload at least 1 short video clip to merge.',
    vmLoadingClips: 'Inspecting uploaded video clips...',
  },
} as const;
