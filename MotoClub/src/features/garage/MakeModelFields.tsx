import { useId, useState } from 'react'
import { useLocale } from '../../shared/i18n'
import { garageCopy } from './copy'
import { motorcycleCatalog } from './motorcycleCatalog'
import './garage.css'

export type MakeModelValue = { make: string; model: string }
type Props = { value: MakeModelValue; onChange: (value: MakeModelValue) => void; disabled: boolean }
const customOption = '__manual__'
const customMotorcycle = 'Кастом'

export default function MakeModelFields({ value, onChange, disabled }: Props) {
  const { locale } = useLocale()
  const copy = garageCopy(locale)
  const id = useId()
  const catalogMake = motorcycleCatalog.find(item => item.make === value.make)
  const [customMake, setCustomMake] = useState(() => Boolean(value.make && !catalogMake))
  const [customModel, setCustomModel] = useState(() => Boolean(value.model && value.model !== customMotorcycle && !catalogMake?.models.includes(value.model)))
  const hasMake = Boolean(value.make.trim())

  return <>
    <p className="field-wide mc-garage-catalog-hint" id={`${id}-hint`}>{copy.hint}</p>
    <div className="mc-garage-catalog-field">
      <label htmlFor={`${id}-make`}>{copy.make}</label>
      <select id={`${id}-make`} name={customMake ? undefined : 'make'} required disabled={disabled}
        aria-describedby={`${id}-hint`} value={customMake ? customOption : value.make}
        onChange={event => {
          const manual = event.target.value === customOption
          setCustomMake(manual); setCustomModel(false)
          onChange({ make: manual ? '' : event.target.value, model: '' })
        }}>
        <option value="" disabled>{copy.selectMake}</option>
        {motorcycleCatalog.map(item => <option key={item.make} value={item.make}>{item.make === customMotorcycle ? copy.custom : item.make}</option>)}
        <option value={customOption}>{copy.otherMake}</option>
      </select>
      {customMake && <label>{copy.customMake}<input name="make" required maxLength={60} disabled={disabled}
        value={value.make} onChange={event => {
          setCustomModel(false)
          onChange({ make: event.target.value, model: '' })
        }}/></label>}
    </div>
    <div className="mc-garage-catalog-field">
      <label htmlFor={`${id}-model`}>{copy.model}</label>
      <select id={`${id}-model`} name={customModel ? undefined : 'model'} required disabled={disabled || !hasMake}
        aria-describedby={`${id}-hint`} value={customModel ? customOption : value.model}
        onChange={event => {
          const manual = event.target.value === customOption
          setCustomModel(manual)
          onChange({ ...value, model: manual ? '' : event.target.value })
        }}>
        <option value="" disabled>{hasMake ? copy.selectModel : copy.firstMake}</option>
        {!customMake && catalogMake?.models.filter(model => model !== customMotorcycle).map(model => <option key={model} value={model}>{model.toLocaleLowerCase(locale) === copy.custom.toLocaleLowerCase(locale) ? `${model} (av.by)` : model}</option>)}
        <option value={customMotorcycle}>{copy.custom}</option>
        <option value={customOption}>{copy.otherModel}</option>
      </select>
      {customModel && <label>{copy.customModel}<input name="model" required maxLength={80} disabled={disabled || !hasMake}
        value={value.model} onChange={event => onChange({ ...value, model: event.target.value })}/></label>}
    </div>
  </>
}
