import type { Locale } from '../../shared/i18n'

const copy = {
  ru: {
    make: 'Марка', model: 'Модель', selectMake: 'Выберите марку', selectModel: 'Выберите модель',
    firstMake: 'Сначала выберите марку', otherMake: 'Марки нет в списке — ввести вручную',
    otherModel: 'Модели нет в списке — ввести вручную', customMake: 'Своя марка', customModel: 'Своя модель',
    hint: 'В списке — часть популярных моделей. Если вашей марки или модели нет, выберите ручной ввод.',
  },
  en: {
    make: 'Make', model: 'Model', selectMake: 'Select a make', selectModel: 'Select a model',
    firstMake: 'Select a make first', otherMake: 'Make not listed — enter manually',
    otherModel: 'Model not listed — enter manually', customMake: 'Custom make', customModel: 'Custom model',
    hint: 'This list includes a selection of popular models. If your make or model is missing, choose manual entry.',
  },
}

export function garageCopy(locale: Locale) { return copy[locale] }
