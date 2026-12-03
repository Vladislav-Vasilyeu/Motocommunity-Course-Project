import {Link} from 'react-router'
import AccountSettings from '../features/account/AccountSettings'
import {useAuth} from '../features/auth/AuthProvider'
import {useLocale} from '../shared/i18n'
import {LoadingState,PageTitle} from '../shared/ui'
import './settings.css'
export default function SecuritySettingsPage(){const {t}=useLocale();const {user,loading}=useAuth();if(loading)return <LoadingState/>;return <div className="settings-page mc-account-page"><Link to={user?.role==='ADMIN'?'/admin':'/settings'}>{t('Настройки')}</Link><PageTitle eyebrow={t('Аккаунт')} title={t('Настройки аккаунта')} description=""/>{user?<AccountSettings/>:<Link to="/login">{t('Войти')}</Link>}</div>}
