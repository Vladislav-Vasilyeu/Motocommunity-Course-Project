import { useState } from 'react'
import { API_URL } from '../../shared/api'
import './profile-cover.css'

export default function ProfileCoverImage({ url }: { url?: string | null }) {
  const source = url && /^\/api\/media\/[0-9a-f-]+$/i.test(url) ? `${API_URL}${url}` : undefined
  const [failed, setFailed] = useState<string>()
  return <div className="mc-profile-cover" aria-hidden="true">
    {source && failed !== source && <img src={source} alt="" crossOrigin="use-credentials" onError={() => setFailed(source)}/>}
  </div>
}
