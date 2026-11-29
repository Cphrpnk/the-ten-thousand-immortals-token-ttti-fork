import { defineDict } from "../core/dict";

/** Site-wide text: document title, language picker, conflict notice. */
export const SITE_TEXT = defineDict({
  en: {
    title: "The Ten Thousand Immortals — TTTI-T",
    languagePicker: "Language",
    currencyPicker: "Currency",
    currencyTooltip: "Currency of the equivalents shown next to crypto amounts",
    themePicker: "Theme",
    themeTooltip: "Color theme: light, dark, or follow your device",
    themeLight: "Light",
    themeDark: "Dark",
    themeSystem: "System",
    conflictNotice: "",
  },
  fr: {
    title: "Les Dix Mille Immortels — TTTI-T",
    languagePicker: "Langue",
    currencyPicker: "Devise",
    currencyTooltip:
      "Devise des équivalents affichés à côté des montants crypto",
    themePicker: "Thème",
    themeTooltip: "Thème de couleur : clair, sombre ou celui de votre appareil",
    themeLight: "Clair",
    themeDark: "Sombre",
    themeSystem: "Système",
    conflictNotice: "En cas de conflit, la version anglaise prévaut.",
  },
  es: {
    title: "Los Diez Mil Inmortales — TTTI-T",
    languagePicker: "Idioma",
    currencyPicker: "Moneda",
    currencyTooltip:
      "Moneda de los equivalentes mostrados junto a los importes en cripto",
    themePicker: "Tema",
    themeTooltip: "Tema de color: claro, oscuro o el de tu dispositivo",
    themeLight: "Claro",
    themeDark: "Oscuro",
    themeSystem: "Sistema",
    conflictNotice: "En caso de conflicto, prevalece la versión en inglés.",
  },
  "zh-Hans": {
    title: "万名不朽者 — TTTI-T",
    languagePicker: "语言",
    currencyPicker: "货币",
    currencyTooltip: "加密货币金额旁显示的等值金额所用货币",
    themePicker: "主题",
    themeTooltip: "颜色主题：浅色、深色或跟随设备",
    themeLight: "浅色",
    themeDark: "深色",
    themeSystem: "跟随系统",
    conflictNotice: "如有冲突，以英文版本为准。",
  },
  "pt-BR": {
    title: "Os Dez Mil Imortais — TTTI-T",
    languagePicker: "Idioma",
    currencyPicker: "Moeda",
    currencyTooltip:
      "Moeda dos equivalentes exibidos ao lado dos valores em cripto",
    themePicker: "Tema",
    themeTooltip: "Tema de cores: claro, escuro ou o do seu dispositivo",
    themeLight: "Claro",
    themeDark: "Escuro",
    themeSystem: "Sistema",
    conflictNotice: "Em caso de conflito, prevalece a versão em inglês.",
  },
  ko: {
    title: "만 명의 불멸자 — TTTI-T",
    languagePicker: "언어",
    currencyPicker: "통화",
    currencyTooltip: "암호화폐 금액 옆에 표시되는 환산 금액의 통화",
    themePicker: "테마",
    themeTooltip: "색상 테마: 밝게, 어둡게 또는 기기 설정 따르기",
    themeLight: "밝게",
    themeDark: "어둡게",
    themeSystem: "시스템",
    conflictNotice: "내용이 상충하는 경우 영어 버전이 우선합니다.",
  },
  "pa-Guru": {
    title: "ਦਸ ਹਜ਼ਾਰ ਅਮਰ — TTTI-T",
    languagePicker: "ਭਾਸ਼ਾ",
    currencyPicker: "ਮੁਦਰਾ",
    currencyTooltip: "ਕ੍ਰਿਪਟੋ ਰਕਮਾਂ ਦੇ ਨਾਲ ਦਿਖਾਏ ਜਾਂਦੇ ਬਰਾਬਰ ਮੁੱਲਾਂ ਦੀ ਮੁਦਰਾ",
    themePicker: "ਥੀਮ",
    themeTooltip: "ਰੰਗ ਥੀਮ: ਹਲਕਾ, ਗੂੜ੍ਹਾ ਜਾਂ ਤੁਹਾਡੇ ਡਿਵਾਈਸ ਵਾਲਾ",
    themeLight: "ਹਲਕਾ",
    themeDark: "ਗੂੜ੍ਹਾ",
    themeSystem: "ਸਿਸਟਮ",
    conflictNotice: "ਟਕਰਾਅ ਦੀ ਸਥਿਤੀ ਵਿੱਚ, ਅੰਗਰੇਜ਼ੀ ਸੰਸਕਰਣ ਨੂੰ ਤਰਜੀਹ ਦਿੱਤੀ ਜਾਵੇਗੀ।",
  },
});

/** Native name of each language, shown as the picker buttons' accessible name. */
export const LANG_NAMES = {
  en: "English",
  fr: "Français",
  es: "Español",
  "zh-Hans": "简体中文",
  "pt-BR": "Português (Brasil)",
  ko: "한국어",
  "pa-Guru": "ਪੰਜਾਬੀ",
} as const;

/** Short visible label of each language in the picker. */
export const LANG_SHORT_LABELS = {
  en: "EN",
  fr: "FR",
  es: "ES",
  "zh-Hans": "中文",
  "pt-BR": "PT",
  ko: "한국어",
  "pa-Guru": "ਪੰਜਾਬੀ",
} as const;
