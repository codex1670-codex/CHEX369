// What the owl says when asked "what is this page?" / "what can CHEX do?". Local, instant, works offline, English + Tamil.
export const PAGE_HELP = {
  feed:          { en: 'This is your Home feed with posts from people you follow. Tap the heart to like and the bubble to comment.', ta: 'இது உங்கள் முகப்பு. நீங்கள் பின்தொடர்பவர்களின் பதிவுகள் இங்கே வரும். இதயத்தைத் தட்டி விருப்பம் தெரிவிக்கலாம், குமிழியைத் தட்டி கருத்து சொல்லலாம்.' },
  search:        { en: 'Find people, posts and reels here. Type a name, or tap the mic and say it.', ta: 'இங்கே நபர்கள், பதிவுகள், ரீல்ஸ் தேடலாம். பெயரை எழுதுங்கள், அல்லது மைக்கைத் தட்டிச் சொல்லுங்கள்.' },
  reels:         { en: 'Short videos. Swipe up for the next one, tap to pause.', ta: 'சிறிய வீடியோக்கள். அடுத்ததைப் பார்க்க மேலே ஸ்வைப் செய்யுங்கள், நிறுத்த தட்டுங்கள்.' },
  messages:      { en: 'Your chats. Tap a conversation to open it, or start a new one.', ta: 'உங்கள் அரட்டைகள். திறக்க ஒரு உரையாடலைத் தட்டுங்கள், அல்லது புதியதைத் தொடங்குங்கள்.' },
  notifications: { en: 'Everything new: likes, follows and requests. Tap one to jump straight to it.', ta: 'புதியவை எல்லாம் இங்கே: விருப்பங்கள், பின்தொடர்வோர், கோரிக்கைகள். தட்டினால் நேரடியாக அங்கே செல்லும்.' },
  games:         { en: 'Play alone or with friends. Pick a game, then invite someone.', ta: 'தனியாகவோ நண்பர்களுடனோ விளையாடலாம். ஒரு விளையாட்டைத் தேர்ந்து ஒருவரை அழையுங்கள்.' },
  profile:       { en: 'Your profile: posts, stories and highlights. Settings live behind the gear.', ta: 'உங்கள் சுயவிவரம்: பதிவுகள், ஸ்டோரிகள், ஹைலைட்ஸ். அமைப்புகள் கியர் ஐகானுக்குள் உள்ளன.' },
  settings:      { en: 'Change how CHEX looks and works. Try Smart features and CHEX Owl.', ta: 'CHEX எப்படித் தோன்றி செயல்படுகிறது என்பதை இங்கே மாற்றலாம். ஸ்மார்ட் அம்சங்கள் மற்றும் CHEX ஆந்தையைப் பாருங்கள்.' },
  learn:         { en: 'Short lessons and quizzes. You earn coins as you learn.', ta: 'சிறு பாடங்களும் வினாடி வினாக்களும். கற்கும்போது நாணயங்கள் கிடைக்கும்.' },
  snap:          { en: 'The camera with live filters. Take a picture or a video and share it.', ta: 'நேரடி ஃபில்டர்களுடன் கூடிய கேமரா. படம் அல்லது வீடியோ எடுத்துப் பகிரலாம்.' },
  sim3d:         { en: 'Make, scan and view 3D objects.', ta: '3D பொருட்களை உருவாக்கவும், ஸ்கேன் செய்யவும், பார்க்கவும் முடியும்.' },
  stickies:      { en: 'Sticky notes and reminders that can speak and ring.', ta: 'பேசவும் ஒலிக்கவும் கூடிய ஒட்டுக் குறிப்புகளும் நினைவூட்டல்களும்.' },
  gallery:       { en: 'Pictures and videos you took with the CHEX camera.', ta: 'CHEX கேமராவில் எடுத்த படங்கள் மற்றும் வீடியோக்கள்.' },
};
export const DEFAULT_HELP = { en: 'Tap me any time and ask. I can explain this page, a notification, or a picture.', ta: 'எப்போது வேண்டுமானாலும் என்னைத் தட்டிக் கேளுங்கள். இந்தப் பக்கம், அறிவிப்பு அல்லது படத்தை நான் விளக்குவேன்.' };

export const FEATURE_TOUR = [
  { key: 'circle', en: 'Circle to Ask: press and hold, circle anything on the screen, and I will explain it.', ta: 'வட்டமிட்டுக் கேளுங்கள்: அழுத்திப் பிடித்து, திரையில் எதையும் வட்டமிடுங்கள், நான் விளக்குவேன்.' },
  { key: 'orbit', en: 'CHEX Orbit: double-tap any screen for a glass launcher that opens every part of the app.', ta: 'CHEX ஆர்பிட்: எந்தத் திரையிலும் இரண்டு முறை தட்டினால் எல்லா பகுதிகளையும் திறக்கும் கண்ணாடி மெனு வரும்.' },
  { key: 'ai', en: 'CHEX AI: ask questions, draw pictures and get help in English or Tamil, by voice or text.', ta: 'CHEX AI: ஆங்கிலம் அல்லது தமிழில், குரலிலோ எழுத்திலோ கேள்வி கேட்கலாம், படம் வரையலாம்.' },
  { key: 'owl', en: 'Me! I deliver your notifications, and you can drag me anywhere or change my look in Settings.', ta: 'நான்தான்! உங்கள் அறிவிப்புகளைக் கொண்டு வருவேன். என்னை இழுத்து எங்கும் வைக்கலாம், அமைப்புகளில் தோற்றத்தையும் மாற்றலாம்.' },
];
export const pageHelp = (route, lang) => (PAGE_HELP[route] || DEFAULT_HELP)[lang === 'ta' ? 'ta' : 'en'];
