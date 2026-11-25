import { NavLink, Outlet } from 'react-router'
import { useLocale } from '../shared/i18n'
import Icon from '../shared/Icon'
import './travel.css'

export default function TravelPage() {
  const { t } = useLocale()
  const tabs = [
    { to: '/travel/trips', label: 'Поездки', icon: 'users' },
    { to: '/travel/routes', label: 'Маршруты', icon: 'route' },
    { to: '/travel/map', label: 'Карта и места', icon: 'map' },
  ]
  return <section className="mc-travel-hub">
    <div className="mc-travel-intro"><Icon name="route" size={22}/><div><h1>{t('Мотопутешествия')}</h1><p>{t('Планируйте поездки, выбирайте маршруты и находите места по пути.')}</p></div></div>
    <nav className="mc-travel-tabs" aria-label={t('Мотопутешествия')}>
      {tabs.map(tab => <NavLink key={tab.to} to={tab.to}><Icon name={tab.icon}/><span>{t(tab.label)}</span></NavLink>)}
    </nav>
    <div className="mc-travel-content"><Outlet/></div>
  </section>
}
