import 'i18next';
import type { bg } from './bg';

// Makes t('...') keys type-checked: a typo in a key is a compile error.
declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: typeof bg };
  }
}
