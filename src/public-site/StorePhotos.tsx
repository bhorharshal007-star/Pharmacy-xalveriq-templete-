import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/i18n.tsx';
import shelves from '../assets/pharmacy-shelves.jpg';
import packs from '../assets/medicine-packs.jpg';

import firstAid from '../assets/first-aid.jpg';
import bottles from '../assets/amber-bottles.jpg';
import equipment from '../assets/clinical-tools.jpg';

const photos = [
  {src:packs, en:'Medicine packs', hi:'दवा के पैक'},
  {src:shelves, en:'Pharmacy shelves and counter', hi:'फ़ार्मेसी की अलमारियाँ और काउंटर'},
  {src:bottles, en:'Dispensing bottles', hi:'दवा की शीशियाँ'},
  {src:firstAid, en:'First aid supplies', hi:'प्राथमिक उपचार सामग्री'},
  {src:equipment, en:'Clinical supplies', hi:'चिकित्सा सामग्री'}
];

export function StorePhotos() {
  const {pick} = useI18n();
  const [active,setActive] = useState(0);
  const [playing,setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const stop = () => {if (motion.matches) setPlaying(false);};
    motion.addEventListener('change',stop);
    return () => motion.removeEventListener('change',stop);
  },[]);
  const [interacting,setInteracting] = useState(false);
  useEffect(() => {
    if (!playing || interacting) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setActive(i => (i+1)%photos.length);
    },7200);
    return () => clearInterval(timer);
  },[playing,interacting]);
  return <figure className="store-photos" onMouseEnter={()=>setInteracting(true)} onMouseLeave={()=>setInteracting(false)}
    onFocusCapture={()=>setInteracting(true)} onBlurCapture={event=>{if (!event.currentTarget.contains(event.relatedTarget)) setInteracting(false)}} aria-label={pick('Sample pharmacy photos','फ़ार्मेसी के सांकेतिक चित्र')}>
    {photos.map((photo,i)=><img key={photo.src} src={photo.src} alt={pick(photo.en,photo.hi)} aria-hidden={active!==i} className={active===i?'visible':''} />)}
    <figcaption><span><small className="photo-count">{String(active+1).padStart(2,'0')} / 05</small>{pick(photos[active].en,photos[active].hi)}</span><div>
      <button type="button" onClick={()=>setPlaying(!playing)}>{playing?pick('Pause','रोकें'):pick('Play','चलाएँ')}</button>
      <button type="button" aria-label={pick('Next photo','अगला चित्र')} onClick={()=>{setPlaying(false);setActive(i=>(i+1)%photos.length)}}>→</button>
    </div></figcaption>
  </figure>
}
