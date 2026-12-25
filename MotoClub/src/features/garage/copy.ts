import type { Locale } from '../../shared/i18n'

const copy = {
  ru: {
    make: 'Марка', model: 'Модель', selectMake: 'Выберите марку', selectModel: 'Выберите модель',
    firstMake: 'Сначала выберите марку', otherMake: 'Марки нет в списке — ввести вручную',
    otherModel: 'Модели нет в списке — ввести вручную', customMake: 'Марка вручную', customModel: 'Модель вручную', custom: 'Кастом',
    hint: 'Каталог — офлайн-снимок марок и моделей moto.av.by. Для переделанного или самодельного мотоцикла выберите «Кастом». Если нужного варианта нет, введите его вручную.',
  },
  en: {
    make: 'Make', model: 'Model', selectMake: 'Select a make', selectModel: 'Select a model',
    firstMake: 'Select a make first', otherMake: 'Make not listed — enter manually',
    otherModel: 'Model not listed — enter manually', customMake: 'Enter make', customModel: 'Enter model', custom: 'Custom',
    hint: 'The catalog is an offline snapshot of makes and models from moto.av.by. For a modified or homemade motorcycle, choose Custom. If an option is missing, enter it manually.',
  },
}

export function garageCopy(locale: Locale) { return copy[locale] }
